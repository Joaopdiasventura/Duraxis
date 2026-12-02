import type { QueryPredicate } from "./query.js";

export type AggregateFunction = "count" | "countDistinct" | "sum" | "avg" | "min" | "max";

export interface AggregateExpression<
  F extends AggregateFunction = AggregateFunction,
  K extends string | undefined = string | undefined,
> {
  readonly type: "aggregate";
  readonly function: F;
  readonly field: K;
}

export interface FieldExpression {
  readonly type: "field";
  readonly field: string;
}

export interface RawSelection {
  readonly alias: string;
  readonly expression: AggregateExpression | FieldExpression;
}

export interface LogicalAggregation {
  readonly select: readonly RawSelection[];
  readonly groupBy: readonly string[];
  readonly having?: QueryPredicate;
}

export type RawRow = Readonly<Record<string, unknown>>;
export type AggregateStrategy = "scalar" | "hash" | "stream";

function expression<F extends AggregateFunction, K extends string | undefined>(
  fn: F,
  field: K,
): AggregateExpression<F, K> {
  return Object.freeze({ type: "aggregate", function: fn, field });
}

export function count(): AggregateExpression<"count", undefined>;
export function count<K extends string>(field: K): AggregateExpression<"count", K>;

export function count(field?: string): AggregateExpression<"count"> {
  return expression("count", field);
}

export const countDistinct = <K extends string>(
  field: K,
): AggregateExpression<"countDistinct", K> => expression("countDistinct", field);

export const sum = <K extends string>(field: K): AggregateExpression<"sum", K> =>
  expression("sum", field);

export const avg = <K extends string>(field: K): AggregateExpression<"avg", K> =>
  expression("avg", field);

export const min = <K extends string>(field: K): AggregateExpression<"min", K> =>
  expression("min", field);

export const max = <K extends string>(field: K): AggregateExpression<"max", K> =>
  expression("max", field);
