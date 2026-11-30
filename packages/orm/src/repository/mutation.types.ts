import type { PrimaryKeyValue } from "@duraxis/core";
import type { WriteInput } from "../metadata/entity-metadata.js";
import type { Where } from "../query/where-operator.js";
export type RecordSelector<TEntity extends object> =
  | { readonly id: PrimaryKeyValue; readonly where?: never }
  | { readonly where: Where<TEntity>; readonly id?: never };
export type BatchUpdate<TEntity extends object> = RecordSelector<TEntity> & {
  readonly changes: WriteInput<TEntity>;
};
export type BatchDelete<TEntity extends object> = RecordSelector<TEntity>;
