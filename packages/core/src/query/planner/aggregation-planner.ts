import {
  fieldDefinition,
  indexFields,
  primaryColumn,
  type CollectionDefinition,
} from "../../catalog/collection-schema.js";
import type { LogicalQuery, QueryOrder, QueryPredicate } from "../model/query.js";
import type { PhysicalAccess, PhysicalAggregation } from "./physical-plan.js";
import type { AccessCandidate } from "./access-path-enumerator.js";
import { PredicateAnalyzer } from "./predicate-analyzer.js";
import { assertIndexedAccess } from "./access-policy.js";

export function predicateFields(predicate: QueryPredicate | undefined): string[] {
  if (!predicate) return [];

  if (predicate.type === "and" || predicate.type === "or")
    return predicate.predicates.flatMap(predicateFields);

  return predicate.type === "not" ? predicateFields(predicate.predicate) : [predicate.field];
}

export function provesPresence(predicate: QueryPredicate | undefined, field: string): boolean {
  if (!predicate) return false;

  if (predicate.type === "and") return predicate.predicates.some((p) => provesPresence(p, field));

  if (predicate.type === "or")
    return (
      predicate.predicates.length > 0 && predicate.predicates.every((p) => provesPresence(p, field))
    );

  return predicate.type !== "not" && predicate.type !== "isMissing" && predicate.field === field;
}

export function indexPopulationSafe(
  schema: CollectionDefinition,
  index: string,
  where?: QueryPredicate,
): boolean {
  const definition = schema.indexes.find((item) => item.name === index);

  return (
    !!definition &&
    indexFields(definition).every((part) => {
      const field = fieldDefinition(schema, part.field);
      return field?.primary || field?.required || provesPresence(where, part.field);
    })
  );
}

export function rootField(query: LogicalQuery, field: string): string {
  const prefix = `${query.alias ?? query.collection}.`;
  return field.startsWith(prefix) ? field.slice(prefix.length) : field;
}

export function aggregateInputFields(query: LogicalQuery): string[] {
  return [
    ...new Set([
      ...predicateFields(query.where),
      ...(query.aggregation?.groupBy ?? []),
      ...(query.aggregation?.select.flatMap((s) =>
        s.expression.field === undefined ? [] : [s.expression.field],
      ) ?? []),
    ]),
  ];
}

export function safeAggregateAccess(
  access: PhysicalAccess,
  schema: CollectionDefinition,
  where?: QueryPredicate,
): boolean {
  if (access.type === "union" || access.type === "intersection")
    return access.inputs.every((input) => safeAggregateAccess(input, schema, where));

  return !("index" in access) || indexPopulationSafe(schema, access.index, where);
}

export function coveringAccess(
  query: LogicalQuery,
  schema: CollectionDefinition,
  access: PhysicalAccess,
): boolean {
  if (access.type === "union" || access.type === "intersection" || access.type === "empty")
    return false;

  const available = new Set([
    "$id",
    primaryColumn(schema)[0],
    ...("index" in access
      ? indexFields(schema.indexes.find((index) => index.name === access.index)!).map(
          (part) => part.field,
        )
      : []),
  ]);

  const needed = [
    ...aggregateInputFields(query)
      .map((field) => rootField(query, field))
      .filter((field) => !field.includes(".")),
    ...(query.joins ?? [])
      .filter((join) => join.source === (query.alias ?? query.collection))
      .flatMap((join) => join.keys.map((key) => key.source)),
  ];

  return needed.every((field) => available.has(field));
}

export function aggregateGroupOrder(
  query: LogicalQuery,
  schema: CollectionDefinition,
  access: PhysicalAccess,
  where?: QueryPredicate,
): readonly QueryOrder[] | undefined {
  const groups = query.aggregation!.groupBy;

  if (!groups.length) return [];

  const canonical = groups.map((field) => rootField(query, field));

  if (canonical.some((field) => field.includes("."))) return undefined;

  const constraints = new PredicateAnalyzer().analyze(where, schema).constraints;
  const fixed = new Set([...constraints].filter(([, c]) => c.hasEquality).map(([field]) => field));
  const varying = canonical.filter((field) => !fixed.has(field));

  let physical: readonly QueryOrder[] = [];

  if (access.type === "secondary-index-scan" || access.type === "secondary-index-range-scan") {
    const index = schema.indexes.find((index) => index.name === access.index)!;

    physical = indexFields(index).map((part) => ({
      field: part.field,
      direction: access.direction === "DESC" ? (part.order === "ASC" ? "DESC" : "ASC") : part.order,
    }));
  } else if (access.type === "collection-scan" || access.type === "primary-range-scan")
    physical = [{ field: "$id", direction: "ASC" }];

  const order = physical.filter((item) => !fixed.has(item.field)).slice(0, varying.length);

  const canonicalPrimary = (field: string) =>
    fieldDefinition(schema, field)?.primary ? "$id" : field;

  if (
    order.length !== varying.length ||
    !order.every((item) =>
      varying.some((field) => canonicalPrimary(field) === canonicalPrimary(item.field)),
    )
  )
    return undefined;

  return order.map((item) => ({
    field:
      groups[
        canonical.findIndex((field) => canonicalPrimary(field) === canonicalPrimary(item.field))
      ]!,
    direction: item.direction,
  }));
}

export function physicalAggregation(
  query: LogicalQuery,
  schema: CollectionDefinition,
  access: PhysicalAccess,
  where?: QueryPredicate,
): PhysicalAggregation {
  const aggregation = query.aggregation!;
  const projection =
    !aggregation.groupBy.length && aggregation.select.every((s) => s.expression.type === "field");

  const order = aggregateGroupOrder(query, schema, access, where);
  const inputIndexOnly = coveringAccess(query, schema, access);

  return {
    ...aggregation,
    strategy: projection
      ? "projection"
      : !aggregation.groupBy.length
        ? "scalar"
        : order
          ? "stream"
          : "hash",
    inputIndexOnly,
    indexOnly: inputIndexOnly && !query.joins?.length,
    groupOrder: order ?? [],
  };
}

export function chooseAggregateAccess(
  query: LogicalQuery,
  schema: CollectionDefinition,
  candidates: readonly AccessCandidate[],
  where?: QueryPredicate,
): AccessCandidate {
  const choices = [...candidates];

  for (const index of schema.indexes)
    if (indexPopulationSafe(schema, index.name, where))
      choices.push({
        access: {
          type: "secondary-index-scan",
          collection: schema.name,
          index: index.name,
          direction: "ASC",
          producedOrdering: indexFields(index).map((part) => ({
            field: part.field,
            direction: part.order,
          })),
          deterministicOrdering: true,
        },
        rulePriority: 80,
        constrainedFields: 0,
        reason: "aggregate index scan",
      });

  const usable = choices.filter((candidate) => {
    if (!safeAggregateAccess(candidate.access, schema, where)) return false;

    if (query.accessPolicy === "require-index")
      try {
        assertIndexedAccess(candidate.access);
      } catch {
        return false;
      }

    return true;
  });

  const rank = (candidate: AccessCandidate): number =>
    candidate.access.type === "empty" ||
    candidate.access.type === "primary-lookup" ||
    candidate.access.type === "unique-index-lookup"
      ? 0
      : candidate.constrainedFields
        ? 1
        : coveringAccess(query, schema, candidate.access)
          ? 2
          : query.aggregation!.groupBy.length &&
              aggregateGroupOrder(query, schema, candidate.access, where)
            ? 3
            : candidate.access.type === "collection-scan"
              ? 4
              : 5;

  usable.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.constrainedFields - a.constrainedFields ||
      Number(coveringAccess(query, schema, b.access)) -
        Number(coveringAccess(query, schema, a.access)) ||
      Number(!!aggregateGroupOrder(query, schema, b.access, where)) -
        Number(!!aggregateGroupOrder(query, schema, a.access, where)) ||
      a.rulePriority - b.rulePriority,
  );

  if (!usable.length)
    throw new Error(
      "Aggregation requires a population-safe indexed access path under this access policy",
    );

  return usable[0]!;
}
