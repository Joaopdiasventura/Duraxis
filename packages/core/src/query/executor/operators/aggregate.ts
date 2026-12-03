import {
  fieldDefinition,
  indexedValue,
  type CollectionDefinition,
  type IndexScalar,
} from "../../../catalog/collection-schema.js";
import {
  compareIndexScalars,
  encodeSecondaryKey,
  encodeScalar,
} from "../../../indexes/index-key.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";
import type { QueryContext } from "../../context/query-context.js";
import type { LogicalAggregation, RawRow } from "../../model/aggregation.js";
import type { QueryOrder } from "../../model/query.js";
import type { QueryRow } from "../predicate.js";
import type { QueryOperator } from "./operators.js";

export interface RawOperator {
  readonly name: string;
  execute(context: QueryContext): AsyncIterable<RawRow>;
}

interface Accumulator {
  n: number;
  total: number;
  correction: number;
  extreme: IndexScalar | null;
  seen?: Set<string>;
  previous?: string;
}

interface Group {
  keys: readonly IndexScalar[];
  accumulators: Accumulator[];
  bytes: number;
  distinct: number;
}

const keyOf = (keys: readonly IndexScalar[]) =>
  keys.length ? Buffer.from(encodeSecondaryKey(keys)).toString("hex") : "";

function compareGroupValues(a: IndexScalar, b: IndexScalar): number {
  if (a === b) return 0;

  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : 1;

  if (a instanceof Date && b instanceof Date) {
    const left = a.getTime(),
      right = b.getTime();
    return left < right ? -1 : left > right ? 1 : 0;
  }

  return compareIndexScalars(a, b);
}

export function aggregateValue(
  schema: CollectionDefinition,
  row: QueryRow,
  field: string,
): IndexScalar | null {
  return indexedValue(row.document, field, fieldDefinition(schema, field), row.id) ?? null;
}

export function projectedValue(
  schema: CollectionDefinition,
  row: QueryRow,
  field: string,
): unknown {
  return fieldDefinition(schema, field)?.type === "json"
    ? (row.document[field] ?? null)
    : aggregateValue(schema, row, field);
}

class Accumulators {
  private bytes = 0;
  private groups = 0;
  private distinct = 0;

  private readonly memory;

  public constructor(
    readonly context: QueryContext,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
    readonly orderedRootFields: ReadonlySet<string> = new Set(),
  ) {
    this.memory = context.resources.reserve({});
  }

  public create(keys: readonly IndexScalar[], key = keyOf(keys)): Group {
    if (++this.groups > this.context.limits.maxAggregateGroups)
      throw new ResourceExhaustedError("aggregateGroups", this.context.limits.maxAggregateGroups);

    const group: Group = {
      keys,
      accumulators: this.aggregation.select.map((selection) => ({
        n: 0,
        total: 0,
        correction: 0,
        extreme: null,
        ...(selection.expression.type === "aggregate" &&
        selection.expression.function === "countDistinct"
          ? { seen: new Set<string>() }
          : {}),
      })),

      bytes:
        estimateBytes(keys, this.context.limits.maxQueryWorkingBytes, 8) +
        key.length * 2 +
        this.aggregation.select.length * 128 +
        128,
      distinct: 0,
    };

    this.bytes += group.bytes;
    this.memory.resize({ workingBytes: this.bytes });

    return group;
  }

  public add(group: Group, row: QueryRow): void {
    this.context.assertActive();

    for (let i = 0; i < this.aggregation.select.length; i++) {
      const expression = this.aggregation.select[i]!.expression;

      if (expression.type !== "aggregate") continue;

      const accumulator = group.accumulators[i]!;
      const value =
        expression.field === undefined
          ? null
          : expression.function === "count" &&
              fieldDefinition(this.schema, expression.field)?.type === "json"
            ? row.document[expression.field] == null
              ? null
              : true
            : aggregateValue(this.schema, row, expression.field);

      if (expression.field !== undefined && value === null) continue;

      if (expression.function === "countDistinct") {
        const key = Buffer.from(encodeScalar(value!)).toString("hex");

        if (this.orderedRootFields.has(expression.field!)) {
          if (accumulator.previous === key) continue;

          const difference = (key.length - (accumulator.previous?.length ?? 0)) * 2;

          this.charge(group, difference);

          accumulator.previous = key;
        } else {
          if (accumulator.seen!.has(key)) continue;

          if (++this.distinct > this.context.limits.maxDistinctValues)
            throw new ResourceExhaustedError(
              "distinctValues",
              this.context.limits.maxDistinctValues,
            );

          group.distinct++;

          this.charge(group, key.length * 2 + 64);

          accumulator.seen!.add(key);
        }
      }

      if (++accumulator.n > Number.MAX_SAFE_INTEGER)
        throw new RangeError("Aggregate count overflow");

      if (expression.function === "sum" || expression.function === "avg") {
        if (typeof value !== "number" || !Number.isFinite(value))
          throw new Error("Numeric aggregate received a nonfinite or nonnumeric value");

        const delta = value - accumulator.correction,
          next = accumulator.total + delta;

        if (!Number.isFinite(next)) throw new RangeError("Numeric aggregate overflow");

        accumulator.correction = next - accumulator.total - delta;
        accumulator.total = next;
      } else if (expression.function === "min" || expression.function === "max") {
        if (
          accumulator.extreme === null ||
          (expression.function === "min"
            ? compareIndexScalars(value!, accumulator.extreme) < 0
            : compareIndexScalars(value!, accumulator.extreme) > 0)
        ) {
          const previous =
            typeof accumulator.extreme === "string" ? accumulator.extreme.length * 2 : 0;

          const next = typeof value === "string" ? value.length * 2 : 0;

          this.charge(group, next - previous);

          accumulator.extreme = value;
        }
      }
    }
  }

  public result(group: Group): RawRow {
    return Object.fromEntries(
      this.aggregation.select.map((selection, i) => {
        const expression = selection.expression,
          accumulator = group.accumulators[i]!;

        const value =
          expression.type === "field"
            ? (group.keys[this.aggregation.groupBy.indexOf(expression.field)] ?? null)
            : expression.function === "count" || expression.function === "countDistinct"
              ? accumulator.n
              : !accumulator.n
                ? null
                : expression.function === "sum"
                  ? accumulator.total
                  : expression.function === "avg"
                    ? accumulator.total / accumulator.n
                    : accumulator.extreme;

        return [selection.alias, value];
      }),
    );
  }

  public release(group: Group) {
    this.groups--;
    this.distinct -= group.distinct;
    this.bytes -= group.bytes;
    this.memory.resize({ workingBytes: this.bytes });
  }

  public close() {
    this.memory.release();
  }

  private charge(group: Group, bytes: number) {
    group.bytes += bytes;
    this.bytes += bytes;
    this.memory.resize({ workingBytes: this.bytes });
  }
}

export class ScalarAggregate implements RawOperator {
  public readonly name = "ScalarAggregate";

  public constructor(
    readonly input: QueryOperator,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
    readonly orderedRootFields: ReadonlySet<string> = new Set(),
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<RawRow> {
    const state = new Accumulators(context, this.aggregation, this.schema, this.orderedRootFields);

    try {
      const group = state.create([]);

      for await (const row of this.input.execute(context)) state.add(group, row);

      context.assertActive();

      yield state.result(group);
    } finally {
      state.close();
    }
  }
}

export class HashAggregate implements RawOperator {
  public readonly name = "HashAggregate";

  public constructor(
    readonly input: QueryOperator,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<RawRow> {
    const state = new Accumulators(context, this.aggregation, this.schema),
      groups = new Map<string, Group>();

    try {
      if (!this.aggregation.groupBy.length) groups.set("", state.create([]));

      for await (const row of this.input.execute(context)) {
        const keys = this.aggregation.groupBy.map((field) =>
            aggregateValue(this.schema, row, field),
          ),
          key = keyOf(keys);

        let group = groups.get(key);

        if (!group) {
          group = state.create(keys, key);
          groups.set(key, group);
        }

        state.add(group, row);
      }

      for (const [key, group] of groups) {
        context.assertActive();
        yield state.result(group);

        groups.delete(key);
        state.release(group);
      }
    } finally {
      groups.clear();
      state.close();
    }
  }
}

export class StreamAggregate implements RawOperator {
  public readonly name = "StreamAggregate";

  public constructor(
    readonly input: QueryOperator,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
    readonly order: readonly QueryOrder[],
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<RawRow> {
    const orderPositions = this.order.map((order) => {
      const position = this.aggregation.groupBy.indexOf(order.field);
      if (position < 0) throw new Error("Stream aggregate ordering must use grouping fields");
      return position;
    });

    const state = new Accumulators(context, this.aggregation, this.schema);

    let group: Group | undefined, previous: readonly IndexScalar[] | undefined;

    try {
      if (!this.aggregation.groupBy.length) group = state.create([]);

      for await (const row of this.input.execute(context)) {
        const keys = this.aggregation.groupBy.map((field) =>
          aggregateValue(this.schema, row, field),
        );

        if (previous)
          for (let i = 0; i < orderPositions.length; i++) {
            const position = orderPositions[i]!;
            const comparison =
              compareGroupValues(previous[position]!, keys[position]!) *
              (this.order[i]!.direction === "DESC" ? -1 : 1);

            if (comparison > 0) throw new Error("Stream aggregate input is not ordered");
            if (comparison < 0) break;
          }

        previous = keys;

        if (group && !group.keys.every((value, i) => compareGroupValues(value, keys[i]!) === 0)) {
          yield state.result(group);
          state.release(group);
          group = undefined;
        }

        if (!group) group = state.create(keys);

        state.add(group, row);
      }

      if (group) {
        context.assertActive();
        yield state.result(group);
      }
    } finally {
      state.close();
    }
  }
}

export class RawProjection implements RawOperator {
  public readonly name = "RawProjection";

  public constructor(
    readonly input: QueryOperator,
    readonly aggregation: LogicalAggregation,
    readonly schema: CollectionDefinition,
  ) {}

  public async *execute(context: QueryContext): AsyncIterable<RawRow> {
    for await (const row of this.input.execute(context)) {
      context.assertActive();

      yield Object.fromEntries(
        this.aggregation.select.map((selection) => [
          selection.alias,
          projectedValue(this.schema, row, selection.expression.field!),
        ]),
      );
    }
  }
}
