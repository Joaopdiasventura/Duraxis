import type { CollectionDefinition, IndexScalar } from "../../catalog/collection-schema.js";
import type { LogicalAggregation, RawRow } from "../model/aggregation.js";
import type { QueryContext } from "../context/query-context.js";
import {
  aggregateValue,
  projectedValue,
  type RawOperator,
} from "../executor/operators/aggregate.js";
import type { QueryOperator } from "../executor/operators/operators.js";
import type { QueryRow } from "../executor/predicate.js";
import { compareIndexScalars } from "../../indexes/index-key.js";
import { estimateBytes, ResourceExhaustedError } from "../../resources/resource-manager.js";

export class ReferenceAggregate implements RawOperator {
  public readonly name = "ReferenceAggregate";

  public constructor(
    readonly input: QueryOperator,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<RawRow> {
    const memory = context.resources.reserve({}),
      buckets = new Map<string, { keys: IndexScalar[]; rows: QueryRow[] }>();

    let bytes = 0,
      distinct = 0;

    const project = (row: QueryRow): RawRow =>
      Object.fromEntries(
        this.aggregation.select.map((selection) => [
          selection.alias,
          projectedValue(this.schema, row, selection.expression.field!),
        ]),
      );

    if (
      !this.aggregation.groupBy.length &&
      this.aggregation.select.every((selection) => selection.expression.type === "field")
    ) {
      try {
        for await (const row of this.input.execute(context)) yield project(row);
      } finally {
        memory.release();
      }

      return;
    }

    try {
      if (!this.aggregation.groupBy.length) buckets.set("[]", { keys: [], rows: [] });

      for await (const row of this.input.execute(context)) {
        context.assertActive();

        const keys = this.aggregation.groupBy.map((field) =>
            aggregateValue(this.schema, row, field),
          ),
          identity = JSON.stringify(keys);

        let bucket = buckets.get(identity);

        if (!bucket) {
          if (buckets.size >= context.limits.maxAggregateGroups)
            throw new ResourceExhaustedError("aggregateGroups", context.limits.maxAggregateGroups);

          buckets.set(identity, (bucket = { keys, rows: [] }));
        }

        bytes +=
          estimateBytes(
            row,
            context.limits.maxQueryWorkingBytes,
            context.limits.maxDocumentDepth + 6,
          ) +
          identity.length * 2 +
          128;

        memory.resize({ workingBytes: bytes });

        bucket.rows.push(row);
      }

      for (const bucket of buckets.values()) {
        const entries = this.aggregation.select.map((selection) => {
          const expression = selection.expression;

          if (expression.type === "field")
            return [
              selection.alias,
              bucket.keys[this.aggregation.groupBy.indexOf(expression.field)] ?? null,
            ];

          if (expression.function === "count" && expression.field === undefined)
            return [selection.alias, bucket.rows.length];

          if (expression.function === "count")
            return [
              selection.alias,
              bucket.rows.filter(
                (row) => projectedValue(this.schema, row, expression.field!) !== null,
              ).length,
            ];

          const values = bucket.rows
            .map((row) => aggregateValue(this.schema, row, expression.field!))
            .filter((value): value is Exclude<IndexScalar, null> => value !== null);

          if (expression.function === "countDistinct") {
            const unique = new Set(
              values.map((value) =>
                JSON.stringify([value instanceof Date ? "date" : typeof value, value]),
              ),
            );

            distinct += unique.size;

            if (distinct > context.limits.maxDistinctValues)
              throw new ResourceExhaustedError("distinctValues", context.limits.maxDistinctValues);

            return [selection.alias, unique.size];
          }

          if (!values.length) return [selection.alias, null];

          if (expression.function === "min" || expression.function === "max") {
            values.sort(compareIndexScalars);
            return [selection.alias, expression.function === "min" ? values[0] : values.at(-1)];
          }

          let total = 0,
            correction = 0;

          for (const value of values) {
            if (typeof value !== "number") throw new Error("Invalid numeric aggregate");

            const delta = value - correction,
              next = total + delta;

            if (!Number.isFinite(next)) throw new RangeError("Numeric aggregate overflow");

            correction = next - total - delta;
            total = next;
          }

          return [selection.alias, expression.function === "avg" ? total / values.length : total];
        });

        context.assertActive();
        yield Object.fromEntries(entries) as RawRow;
      }
    } finally {
      buckets.clear();
      memory.release();
    }
  }
}
