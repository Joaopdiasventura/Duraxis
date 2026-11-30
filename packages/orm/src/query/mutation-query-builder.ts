import type { MutationExplainResult } from "@duraxis/core";
import type {
  DeleteResult,
  UpdateResult,
  MutationOptions,
  LockOptions,
  QueryPredicate,
} from "@duraxis/core";
import type { EntityProperty } from "../metadata/entity-metadata.js";
import type { QueryBuilder } from "./query-builder.js";
import type { QueryComparisonOperator, QueryComparisonValue, Where } from "./where-operator.js";

type Result<O extends "update" | "delete"> = O extends "update" ? UpdateResult : DeleteResult;
export class MutationQueryBuilder<TEntity extends object, O extends "update" | "delete"> {
  public constructor(
    private readonly builder: QueryBuilder<TEntity>,
    private readonly run: (where: QueryPredicate, options: MutationOptions) => Promise<Result<O>>,
    private readonly describe: (
      where: QueryPredicate,
      options: MutationOptions,
    ) => Promise<MutationExplainResult>,
    private readonly options: MutationOptions = {},
  ) {
    const query = builder.toLogicalQuery();

    if (
      query.projection ||
      query.orderBy?.length ||
      query.limit !== undefined ||
      query.cursor !== undefined
    )
      throw new Error(
        "Mutation builders do not support projection, ordering, pagination or limits",
      );
  }

  private with(
    builder: QueryBuilder<TEntity>,
    options = this.options,
  ): MutationQueryBuilder<TEntity, O> {
    return new MutationQueryBuilder(builder, this.run, this.describe, options);
  }

  public where<K extends EntityProperty<TEntity>, C extends QueryComparisonOperator<TEntity[K]>>(
    property: K,
    operator: C,
    ...value: QueryComparisonValue<TEntity[K], C> extends never
      ? []
      : [QueryComparisonValue<TEntity[K], C>]
  ): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.where(property, operator, ...value));
  }

  public andWhere<K extends EntityProperty<TEntity>, C extends QueryComparisonOperator<TEntity[K]>>(
    property: K,
    operator: C,
    ...value: QueryComparisonValue<TEntity[K], C> extends never
      ? []
      : [QueryComparisonValue<TEntity[K], C>]
  ): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.andWhere(property, operator, ...value));
  }

  public orWhere<K extends EntityProperty<TEntity>, C extends QueryComparisonOperator<TEntity[K]>>(
    property: K,
    operator: C,
    ...value: QueryComparisonValue<TEntity[K], C> extends never
      ? []
      : [QueryComparisonValue<TEntity[K], C>]
  ): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.orWhere(property, operator, ...value));
  }

  public andWhereGroup(where: Where<TEntity>): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.andWhereGroup(where));
  }

  public orWhereGroup(where: Where<TEntity>): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.orWhereGroup(where));
  }

  public notWhere(where: Where<TEntity>): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.notWhere(where));
  }

  public withSignal(signal: AbortSignal): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder, { ...this.options, signal });
  }

  public setLock(
    mode: "pessimistic_write",
    options: Omit<LockOptions, "mode"> = {},
  ): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.setLock(mode, options));
  }

  public setOnLocked(
    onLocked: "wait" | "nowait" | "skip_locked",
  ): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder.setOnLocked(onLocked));
  }

  public maxAffectedRows(maxAffectedRows: number): MutationQueryBuilder<TEntity, O> {
    return this.with(this.builder, { ...this.options, maxAffectedRows });
  }

  private predicate(): QueryPredicate {
    const where = this.builder.toLogicalQuery().where;
    if (!where) throw new Error("Mutation predicate cannot be empty");
    return where;
  }

  public async execute(): Promise<Result<O>> {
    return this.run(this.predicate(), {
      ...this.options,
      lock: this.builder.toLogicalQuery().lock,
    });
  }

  public async explain(): Promise<MutationExplainResult> {
    return this.describe(this.predicate(), {
      ...this.options,
      lock: this.builder.toLogicalQuery().lock,
    });
  }
}
