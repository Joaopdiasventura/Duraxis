import { compareIndexScalars } from "../../indexes/index-key.js";
import {
  indexFields,
  primaryColumn,
  type CollectionDefinition,
  type IndexScalar,
} from "../../catalog/collection-schema.js";
import type { LogicalQuery, QueryOrder, QueryPredicate } from "../model/query.js";
import type { PhysicalAccess } from "./physical-plan.js";
import { PredicateAnalyzer, type FieldConstraint } from "./predicate-analyzer.js";

export interface AccessCandidate {
  readonly access: PhysicalAccess;
  readonly rulePriority: number;
  readonly constrainedFields: number;
  readonly reason: string;
}

function ordering(
  fields: readonly QueryOrder[],
): Pick<PhysicalAccess, "producedOrdering" | "deterministicOrdering"> {
  return { producedOrdering: fields, deterministicOrdering: true };
}

function noOrdering(): Pick<PhysicalAccess, "producedOrdering" | "deterministicOrdering"> {
  return { producedOrdering: [], deterministicOrdering: false };
}

function sameOrder(a: readonly QueryOrder[], b: readonly QueryOrder[]): boolean {
  return (
    a.length == b.length &&
    a.every(
      (field, index) => field.field == b[index]!.field && field.direction == b[index]!.direction,
    )
  );
}

function logicalRange(constraint: FieldConstraint) {
  return {
    ...(constraint.gt !== undefined ? { gt: constraint.gt } : {}),
    ...(constraint.gte !== undefined ? { gte: constraint.gte } : {}),
    ...(constraint.lt !== undefined ? { lt: constraint.lt } : {}),
    ...(constraint.lte !== undefined ? { lte: constraint.lte } : {}),
  };
}

export class AccessPathEnumerator {
  public constructor(private readonly analyzer = new PredicateAnalyzer()) {}

  public enumerate(
    query: LogicalQuery,
    schema: CollectionDefinition,
    predicate: QueryPredicate | undefined = query.where,
  ): readonly AccessCandidate[] {
    const candidates: AccessCandidate[] = [
      {
        access: { type: "collection-scan", collection: schema.name, ...noOrdering() },
        rulePriority: 100,
        constrainedFields: 0,
        reason: "fallback collection scan",
      },
    ];

    const analysis = this.analyzer.analyze(predicate, schema);
    if (!analysis.conjunctive) return candidates;

    const impossible = [...analysis.constraints.values()].some((c) => {
      const lower = c.gt !== undefined ? c.gt : c.gte;
      const upper = c.lt !== undefined ? c.lt : c.lte;

      if (c.in?.length === 0) return true;

      if (lower !== undefined && upper !== undefined) {
        const order = compareIndexScalars(lower, upper);
        if (order > 0 || (order === 0 && (c.gt !== undefined || c.lt !== undefined))) return true;
      }

      if (c.hasEquality) {
        if (
          lower !== undefined &&
          (compareIndexScalars(c.equality!, lower) < 0 ||
            (c.gt !== undefined && compareIndexScalars(c.equality!, lower) === 0))
        )
          return true;

        if (
          upper !== undefined &&
          (compareIndexScalars(c.equality!, upper) > 0 ||
            (c.lt !== undefined && compareIndexScalars(c.equality!, upper) === 0))
        )
          return true;

        if (c.in && !c.in.some((value) => compareIndexScalars(value, c.equality!) === 0))
          return true;

        if (
          c.predicates.some(
            (p) =>
              p.type === "comparison" &&
              p.operator === "eq" &&
              compareIndexScalars(p.value, c.equality!) !== 0,
          )
        )
          return true;
      }

      return false;
    });
    if (impossible)
      return [
        {
          access: { type: "empty", collection: schema.name, ...noOrdering() },
          rulePriority: -1,
          constrainedFields: 1,
          reason: "unsatisfiable constraints",
        },
      ];

    const id =
      analysis.constraints.get("$id") ?? analysis.constraints.get(primaryColumn(schema)[0]);

    if (
      id?.hasEquality &&
      (typeof id.equality == "string" ||
        typeof id.equality == "number" ||
        id.equality instanceof Date)
    )
      candidates.push({
        access: {
          type: "primary-lookup",
          collection: schema.name,
          id: id.equality,
          ...ordering([]),
        },
        rulePriority: 0,
        constrainedFields: 1,
        reason: "primary key equality",
      });

    if (id?.in)
      candidates.push({
        access: {
          type: "primary-multi-lookup",
          collection: schema.name,
          ids: id.in.filter(
            (value): value is string | number | Date =>
              typeof value === "string" || typeof value === "number" || value instanceof Date,
          ),
          ...noOrdering(),
        },
        rulePriority: 2,
        constrainedFields: 1,
        reason: "primary key IN",
      });

    if (id && [id.gt, id.gte, id.lt, id.lte].some((value) => value !== undefined))
      candidates.push({
        access: {
          type: "primary-range-scan",
          collection: schema.name,
          range: logicalRange(id),
          ...noOrdering(),
        },
        rulePriority: 10,
        constrainedFields: 1,
        reason: "restricted primary range",
      });

    for (const index of schema.indexes) {
      const fields = indexFields(index);
      const prefix: IndexScalar[] = [];

      for (const part of fields) {
        const constraint = analysis.constraints.get(part.field);
        if (!constraint?.hasEquality) break;
        prefix.push(constraint.equality!);
      }

      const next = fields[prefix.length];
      const rangeConstraint = next ? analysis.constraints.get(next.field) : undefined;

      const hasRange =
        rangeConstraint != null &&
        [rangeConstraint.gt, rangeConstraint.gte, rangeConstraint.lt, rangeConstraint.lte].some(
          (value) => value !== undefined,
        );

      const physicalOrder = fields.map((field) => ({ field: field.field, direction: field.order }));
      const requested = query.orderBy ?? [];

      const remainingOrder = physicalOrder.slice(prefix.length);
      const satisfies = sameOrder(requested, physicalOrder) || sameOrder(requested, remainingOrder);

      const produced = satisfies ? requested : physicalOrder;

      if (prefix.length == fields.length && index.unique) {
        candidates.push({
          access: {
            type: "unique-index-lookup",
            collection: schema.name,
            index: index.name,
            values: prefix,
            ...ordering([]),
          },
          rulePriority: 1,
          constrainedFields: prefix.length,
          reason: "complete unique-index equality",
        });
        continue;
      }

      if (prefix.length || hasRange) {
        candidates.push({
          access: {
            type: "secondary-index-range-scan",
            collection: schema.name,
            index: index.name,
            prefix,
            ...(hasRange ? { range: logicalRange(rangeConstraint!) } : {}),
            direction: "ASC",
            ...(satisfies ? ordering(produced) : noOrdering()),
          },
          rulePriority: hasRange ? 30 - prefix.length : 20 - prefix.length,
          constrainedFields: prefix.length + Number(hasRange),
          reason: hasRange ? "compound prefix plus logical range" : "compound equality prefix",
        });
      } else if (query.orderBy && satisfies) {
        candidates.push({
          access: {
            type: "secondary-index-scan",
            collection: schema.name,
            index: index.name,
            direction: "ASC",
            ...ordering(produced),
          },
          rulePriority: 80,
          constrainedFields: 0,
          reason: "index provides requested ordering",
        });
      }

      const multiple = next ? analysis.constraints.get(next.field)?.in : undefined;

      if (multiple)
        candidates.push({
          access: {
            type: "secondary-multi-lookup",
            collection: schema.name,
            index: index.name,
            prefix,
            values: multiple,
            ...noOrdering(),
          },
          rulePriority: 15,
          constrainedFields: prefix.length + 1,
          reason: "indexed IN traversal",
        });
    }

    return candidates;
  }
}
