import type { QueryContext } from "../context/query-context.js";
import type { LogicalQuery } from "../model/query.js";
import type { RawRow } from "../model/aggregation.js";
import type { PhysicalAggregation } from "../planner/physical-plan.js";
import { joinSchema } from "../model/join-schema.js";
import { aggregationSchema } from "../validation/aggregation-validator.js";
import { validateQuery } from "../validation/query-validator.js";
import {
  fieldDefinition,
  type CollectionDefinition,
  type IndexScalar,
} from "../../catalog/collection-schema.js";
import { compareIndexScalars } from "../../indexes/index-key.js";
import { estimateBytes, ResourceExhaustedError } from "../../resources/resource-manager.js";
import { evaluatePredicate, type QueryRow } from "./predicate.js";
import { Filter, type QueryOperator } from "./operators/operators.js";
import {
  HashAggregate,
  RawProjection,
  ScalarAggregate,
  StreamAggregate,
  type RawOperator,
} from "./operators/aggregate.js";
import { rootField } from "../planner/aggregation-planner.js";

export type AggregateFactory = (input: QueryOperator, schema: CollectionDefinition) => RawOperator;

class QualifyRoot implements QueryOperator {
  public readonly name = "QualifyRoot";

  public constructor(
    readonly input: QueryOperator,
    readonly alias: string,
    readonly collection: string,
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<QueryRow> {
    const schema = context.catalog.get(this.collection)!;

    for await (const row of this.input.execute(context)) {
      const document = { ...row.document, [`${this.alias}.$id`]: row.id };

      for (const [field, value] of Object.entries(row.document))
        document[`${this.alias}.${field}`] = value;

      for (const [field, definition] of Object.entries(schema.fields ?? {}))
        if (definition.primary) document[`${this.alias}.${field}`] = row.id;

      yield { ...row, document };
    }
  }
}

export async function* executeRaw(
  context: QueryContext,
  query: LogicalQuery,
  source: QueryOperator,
  plan: PhysicalAggregation,
  requiresSort: boolean,
  maxSortRows = 10_000,
  factory?: AggregateFactory,
): AsyncIterable<RawRow> {
  validateQuery(query, context.catalog, context.limits);
  if (!query.aggregation) throw new Error("Raw execution requires a raw selection");
  if (query.limit === 0) return;

  const schema = joinSchema(query, context.catalog),
    resultSchema = aggregationSchema(query, schema);

  let input: QueryOperator = source;

  if (query.alias && !query.joins?.length)
    input = new QualifyRoot(input, query.alias, query.collection);

  if (query.where) input = new Filter(input, query.where, query.collection, schema);

  const orderedRootFields = new Set(
    query.aggregation.select.flatMap((selection) =>
      selection.expression.type === "aggregate" &&
      selection.expression.function === "countDistinct" &&
      selection.expression.field !== undefined &&
      fieldDefinition(
        context.catalog.get(query.collection)!,
        rootField(query, selection.expression.field),
      )?.primary
        ? [selection.expression.field]
        : [],
    ),
  );

  const aggregate =
    factory?.(input, schema) ??
    (plan.strategy === "scalar"
      ? new ScalarAggregate(input, query.aggregation, schema, orderedRootFields)
      : plan.strategy === "stream"
        ? new StreamAggregate(input, query.aggregation, schema, plan.groupOrder)
        : plan.strategy === "projection"
          ? new RawProjection(input, query.aggregation, schema)
          : new HashAggregate(input, query.aggregation, schema));

  async function* qualifying(): AsyncIterable<RawRow> {
    for await (const row of aggregate.execute(context)) {
      context.assertActive();

      if (
        !query.aggregation!.having ||
        evaluatePredicate(resultSchema, row, query.aggregation!.having)
      )
        yield row;
    }
  }

  const compare = (a: RawRow, b: RawRow) => {
    for (const order of query.orderBy ?? []) {
      const result = compareIndexScalars(
        a[order.field] as IndexScalar,
        b[order.field] as IndexScalar,
      );

      if (result) return order.direction === "DESC" ? -result : result;
    }

    return 0;
  };

  const project = (row: RawRow): RawRow =>
    Object.fromEntries(
      query.aggregation!.select.map((selection) => {
        if (!Object.hasOwn(row, selection.alias))
          throw new Error("Raw execution produced an incomplete result");
        return [selection.alias, row[selection.alias]];
      }),
    );

  if (!requiresSort) {
    let emitted = 0;

    for await (const row of qualifying()) {
      yield project(row);
      if (query.limit !== undefined && ++emitted >= query.limit) return;
    }

    return;
  }

  if (!Number.isSafeInteger(maxSortRows) || maxSortRows < 1)
    throw new Error("Invalid raw sort row limit");

  const memory = context.resources.reserve({});
  const heap: { row: RawRow; bytes: number; sequence: number }[] = [];

  let bytes = 0,
    sequence = 0;

  const capacity = query.limit ?? maxSortRows;

  const compareEntry = (a: (typeof heap)[number], b: (typeof heap)[number]) =>
    compare(a.row, b.row) || a.sequence - b.sequence;

  const down = () => {
    let i = 0;
    for (;;) {
      let worst = i,
        left = i * 2 + 1,
        right = left + 1;

      if (left < heap.length && compareEntry(heap[left]!, heap[worst]!) > 0) worst = left;
      if (right < heap.length && compareEntry(heap[right]!, heap[worst]!) > 0) worst = right;
      if (worst === i) return;

      [heap[i], heap[worst]] = [heap[worst]!, heap[i]!];

      i = worst;
    }
  };

  try {
    for await (const row of qualifying()) {
      const entry = {
        row,
        bytes:
          estimateBytes(row, context.limits.maxQueryWorkingBytes, context.limits.maxDocumentDepth) +
          96,
        sequence: sequence++,
      };

      if (heap.length < capacity) {
        if (heap.length >= maxSortRows)
          throw new ResourceExhaustedError("rawSortRows", maxSortRows);

        bytes += entry.bytes;

        memory.resize({ workingBytes: bytes });
        heap.push(entry);

        let i = heap.length - 1;

        while (i) {
          const parent = (i - 1) >> 1;

          if (compareEntry(heap[i]!, heap[parent]!) <= 0) break;

          [heap[i], heap[parent]] = [heap[parent]!, heap[i]!];

          i = parent;
        }
      } else if (query.limit === undefined)
        throw new ResourceExhaustedError("rawSortRows", maxSortRows);
      else if (compareEntry(entry, heap[0]!) < 0) {
        bytes += entry.bytes - heap[0]!.bytes;

        memory.resize({ workingBytes: bytes });
        heap[0] = entry;

        down();
      }
    }

    heap.sort(compareEntry);

    for (const entry of heap) {
      context.assertActive();
      yield project(entry.row);
    }
  } finally {
    memory.release();
  }
}
