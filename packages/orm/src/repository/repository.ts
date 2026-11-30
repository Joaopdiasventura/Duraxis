import { iterateBatchInput } from "@duraxis/core";
import type { MutationExplainResult } from "@duraxis/core";
import {
  mutationResult,
  type BatchInput,
  type MutationOptions,
  type BatchMutationOptions,
  type ReturningMode,
  type MutationResult,
  type UpdateResult,
  type DeleteResult,
  type DocumentSelector,
  type DocumentUpdate,
  type QueryPredicate,
} from "@duraxis/core";
import type { BatchUpdate, BatchDelete } from "./mutation.types.js";
import type { Where } from "../query/where-operator.js";
import {
  UniqueIndexViolationError,
  TransactionConcurrency,
  type PrimaryKeyValue,
  type LogicalQuery,
  type QueryPage,
  type QueryRow,
  type Transaction,
} from "@duraxis/core";
import {
  DuplicateRecordError,
  InvalidColumnError,
  InvalidQueryError,
  RecordNotFoundError,
  UniqueIndexViolationOrmError,
} from "../errors/index.js";
import { EntityMapper } from "../mapping/entity-mapper.js";
import type { WriteInput, EntityMetadata } from "../metadata/entity-metadata.js";
import type { FindOptions, FindPage, Relations } from "../query/find-options.js";
import { QueryBuilder } from "../query/query-builder.js";
import { QueryMapper } from "../query/query-mapper.js";
import type { RepositoryRuntime } from "./repository-options.js";
import { RelationLoader } from "../relations/relation-loader.js";
import { RelationOperations } from "../relations/relation-operations.js";

export class Repository<TEntity extends object> {
  readonly #entityMapper: EntityMapper<TEntity>;
  readonly #queryMapper: QueryMapper<TEntity>;

  public constructor(
    public readonly metadata: EntityMetadata<TEntity>,
    private readonly runtime: RepositoryRuntime,
  ) {
    this.#entityMapper = new EntityMapper(metadata);
    this.#queryMapper = new QueryMapper(metadata);
  }

  public create(data: Partial<TEntity>): TEntity {
    this.runtime.assertUsable();
    return this.#entityMapper.create(data);
  }

  public insert(entity: WriteInput<TEntity>): Promise<TEntity> {
    return this.persist(entity, "insert");
  }

  public save(entity: WriteInput<TEntity>): Promise<TEntity> {
    return this.upsert(entity);
  }

  public upsert(entity: WriteInput<TEntity>): Promise<TEntity> {
    return this.persist(entity, "upsert");
  }

  public update(id: PrimaryKeyValue, changes: WriteInput<TEntity>): Promise<TEntity> {
    return this.persist(changes, "update", id);
  }

  private async persist(
    input: WriteInput<TEntity>,
    operation: "insert" | "update" | "upsert",
    id?: PrimaryKeyValue,
  ): Promise<TEntity> {
    this.runtime.assertUsable();

    let result: TEntity | undefined;

    await this.write(async (tx) => {
      const serialized = this.#entityMapper.serialize(input as Partial<TEntity>);

      try {
        const written =
          operation === "insert"
            ? await tx.insertDocument(this.metadata.collection, serialized.document)
            : operation === "update"
              ? await tx.updateDocument(this.metadata.collection, id!, serialized.document)
              : await tx.upsertDocument(this.metadata.collection, serialized.document);

        result = this.#entityMapper.hydrate(written.id, written.document);
      } catch (cause) {
        if (cause instanceof Error && cause.message.startsWith("Record already exists"))
          throw new DuplicateRecordError(cause.message);

        if (cause instanceof Error && cause.message.startsWith("Record not found"))
          throw new RecordNotFoundError(cause.message);

        if (cause instanceof Error && /Immutable|Primary key/.test(cause.message))
          throw new InvalidColumnError(cause.message);

        throw cause;
      }
    });

    if (!result) throw new Error("Persistence returned no entity");

    return result;
  }

  public async delete(id: PrimaryKeyValue): Promise<boolean> {
    this.runtime.assertUsable();

    let deleted = false;

    await this.write(async (tx) => {
      if ((await tx.getDocument(this.metadata.collection, id)) == null) return;
      await tx.deleteDocument(this.metadata.collection, id);
      deleted = true;
    });

    return deleted;
  }

  private mutationResult<T extends UpdateResult | DeleteResult, R extends ReturningMode>(
    result: MutationResult<T, R>,
  ): MutationResult<T, R, TEntity> {
    if ("entities" in result && Array.isArray(result.entities)) {
      return {
        ...result,
        entities: (result.entities as readonly QueryRow[]).map((row) => this.hydrate(row)),
      } as MutationResult<T, R, TEntity>;
    }
    return result as MutationResult<T, R, TEntity>;
  }

  private async executeMutation<R extends ReturningMode = "none">(
    operation: "update",
    where: QueryPredicate,
    changes: WriteInput<TEntity>,
    options?: MutationOptions<R>,
  ): Promise<MutationResult<UpdateResult, R, TEntity>>;

  private async executeMutation<R extends ReturningMode = "none">(
    operation: "delete",
    where: QueryPredicate,
    changes: undefined,
    options?: MutationOptions<R>,
  ): Promise<MutationResult<DeleteResult, R, TEntity>>;

  private async executeMutation<R extends ReturningMode = "none">(
    operation: "update" | "delete",
    where: QueryPredicate,
    changes: WriteInput<TEntity> | undefined,
    options: MutationOptions<R> = {},
  ): Promise<MutationResult<UpdateResult | DeleteResult, R, TEntity>> {
    this.runtime.assertUsable();

    let result!: MutationResult<UpdateResult | DeleteResult, R>;

    await this.write(async (tx) => {
      result =
        operation === "update"
          ? await tx.updateMany(
              this.metadata.collection,
              where,
              this.#entityMapper.serialize(changes as Partial<TEntity>).document,
              options,
            )
          : await tx.deleteMany(this.metadata.collection, where, options);
    }, options.signal);

    return this.mutationResult(result);
  }

  private async explainMutation(
    operation: "update" | "delete",
    where: QueryPredicate,
    options: MutationOptions = {},
  ): Promise<MutationExplainResult> {
    this.runtime.assertUsable();

    if (this.runtime.transaction)
      return this.runtime.transaction.explainMutation(
        this.metadata.collection,
        where,
        operation,
        options,
      );

    const explained = await this.runtime.database.explain({
      collection: this.metadata.collection,
      where,
      accessPolicy: "require-index",
    });

    return {
      ...explained,
      operation,
      collection: this.metadata.collection,
      accessPolicy: "require-index" as const,
      accessPath: explained.plan.access.type,
      fullCollectionScan: false,
      fullIndexScan: false,
      lockStrategy: options.lock
        ? TransactionConcurrency.PESSIMISTIC_WRITE
        : TransactionConcurrency.OPTIMISTIC,
      limitations: [
        "record ownership; no range locks",
        `candidate limit: ${this.runtime.database.resourceLimits.maxSelectionCandidates}`,
      ],
    };
  }

  public async updateOne<R extends ReturningMode = "none">(
    where: Where<TEntity>,
    changes: WriteInput<TEntity>,
    options: MutationOptions<R> = {},
  ): Promise<MutationResult<UpdateResult, R, TEntity>> {
    this.runtime.assertUsable();
    let result!: MutationResult<UpdateResult, R>;
    await this.write(async (tx) => {
      result = await tx.updateOne(
        this.metadata.collection,
        this.#queryMapper.where(where),
        this.#entityMapper.serialize(changes as Partial<TEntity>).document,
        options,
      );
    }, options.signal);
    return this.mutationResult(result);
  }

  public async updateMany<R extends ReturningMode = "none">(
    where: Where<TEntity>,
    changes: WriteInput<TEntity>,
    options: MutationOptions<R> = {},
  ): Promise<MutationResult<UpdateResult, R, TEntity>> {
    this.runtime.assertUsable();

    let result!: MutationResult<UpdateResult, R>;

    await this.write(async (tx) => {
      result = await tx.updateMany(
        this.metadata.collection,
        this.#queryMapper.where(where),
        this.#entityMapper.serialize(changes as Partial<TEntity>).document,
        options,
      );
    }, options.signal);

    return this.mutationResult(result);
  }

  public async updateByIds<R extends ReturningMode = "none">(
    ids: BatchInput<PrimaryKeyValue>,
    changes: WriteInput<TEntity>,
    options: BatchMutationOptions<R> = {},
  ): Promise<MutationResult<UpdateResult, R, TEntity>> {
    this.runtime.assertUsable();

    if (options.mode === "chunked")
      return this.chunkMutation(ids, options, (chunk, signal) =>
        this.updateByIds(chunk, changes, { ...options, mode: "atomic", signal }),
      );

    let result!: MutationResult<UpdateResult, R>;

    await this.write(async (tx) => {
      result = await tx.updateByIds(
        this.metadata.collection,
        ids,
        this.#entityMapper.serialize(changes as Partial<TEntity>).document,
        options,
      );
    }, options.signal);

    return this.mutationResult(result);
  }

  public async updateBatch<R extends ReturningMode = "none">(
    operations: BatchInput<BatchUpdate<TEntity>>,
    options: BatchMutationOptions<R> = {},
  ): Promise<MutationResult<UpdateResult, R, TEntity>> {
    this.runtime.assertUsable();

    if (options.mode === "chunked")
      return this.chunkMutation(operations, options, (chunk, signal) =>
        this.updateBatch(chunk, { ...options, mode: "atomic", signal }),
      );

    const mapper = this.#queryMapper;
    const serializer = this.#entityMapper;

    let signal = options.signal;

    const mapped = (async function* (): AsyncIterable<DocumentUpdate> {
      for await (const operation of iterateBatchInput(operations, signal)) {
        if (
          !operation ||
          typeof operation !== "object" ||
          Object.hasOwn(operation, "id") === Object.hasOwn(operation, "where")
        )
          throw new TypeError("Selector requires exactly one of id or where");

        const selector: DocumentSelector = Object.hasOwn(operation, "id")
          ? { id: operation.id! }
          : { where: mapper.where(operation.where!) };

        yield {
          ...selector,
          changes: serializer.serialize(operation.changes as Partial<TEntity>).document,
        };
      }
    })();

    let result!: MutationResult<UpdateResult, R>;

    await this.write(async (tx) => {
      signal = options.signal ? AbortSignal.any([tx.signal, options.signal]) : tx.signal;
      result = await tx.updateBatch(this.metadata.collection, mapped, options);
    }, options.signal);

    return this.mutationResult(result);
  }

  public async deleteOne<R extends ReturningMode = "none">(
    where: Where<TEntity>,
    options: MutationOptions<R> = {},
  ): Promise<MutationResult<DeleteResult, R, TEntity>> {
    this.runtime.assertUsable();

    let result!: MutationResult<DeleteResult, R>;

    await this.write(async (tx) => {
      result = await tx.deleteOne(
        this.metadata.collection,
        this.#queryMapper.where(where),
        options,
      );
    }, options.signal);

    return this.mutationResult(result);
  }

  public async deleteMany<R extends ReturningMode = "none">(
    where: Where<TEntity>,
    options: MutationOptions<R> = {},
  ): Promise<MutationResult<DeleteResult, R, TEntity>> {
    this.runtime.assertUsable();

    let result!: MutationResult<DeleteResult, R>;

    await this.write(async (tx) => {
      result = await tx.deleteMany(
        this.metadata.collection,
        this.#queryMapper.where(where),
        options,
      );
    }, options.signal);

    return this.mutationResult(result);
  }

  public async deleteByIds<R extends ReturningMode = "none">(
    ids: BatchInput<PrimaryKeyValue>,
    options: BatchMutationOptions<R> = {},
  ): Promise<MutationResult<DeleteResult, R, TEntity>> {
    this.runtime.assertUsable();

    if (options.mode === "chunked")
      return this.chunkMutation(ids, options, (chunk, signal) =>
        this.deleteByIds(chunk, { ...options, mode: "atomic", signal }),
      );

    let result!: MutationResult<DeleteResult, R>;

    await this.write(async (tx) => {
      result = await tx.deleteByIds(this.metadata.collection, ids, options);
    }, options.signal);

    return this.mutationResult(result);
  }

  public async deleteBatch<R extends ReturningMode = "none">(
    operations: BatchInput<BatchDelete<TEntity>>,
    options: BatchMutationOptions<R> = {},
  ): Promise<MutationResult<DeleteResult, R, TEntity>> {
    this.runtime.assertUsable();

    if (options.mode === "chunked")
      return this.chunkMutation(operations, options, (chunk, signal) =>
        this.deleteBatch(chunk, { ...options, mode: "atomic", signal }),
      );

    const mapper = this.#queryMapper;

    let signal = options.signal;

    const mapped = (async function* (): AsyncIterable<DocumentSelector> {
      for await (const operation of iterateBatchInput(operations, signal)) {
        if (
          !operation ||
          typeof operation !== "object" ||
          Object.hasOwn(operation, "id") === Object.hasOwn(operation, "where")
        )
          throw new TypeError("Selector requires exactly one of id or where");

        const selector: DocumentSelector = Object.hasOwn(operation, "id")
          ? { id: operation.id! }
          : { where: mapper.where(operation.where!) };

        yield selector;
      }
    })();

    let result!: MutationResult<DeleteResult, R>;

    await this.write(async (tx) => {
      signal = options.signal ? AbortSignal.any([tx.signal, options.signal]) : tx.signal;
      result = await tx.deleteBatch(this.metadata.collection, mapped, options);
    }, options.signal);

    return this.mutationResult(result);
  }

  private async chunkMutation<T, R extends ReturningMode>(
    input: BatchInput<T>,
    options: BatchMutationOptions<R>,
    execute: (
      chunk: readonly T[],
      signal: AbortSignal,
    ) => Promise<MutationResult<UpdateResult | DeleteResult, R, TEntity>>,
  ): Promise<MutationResult<UpdateResult & DeleteResult, R, TEntity>> {
    if (this.runtime.transaction)
      throw new Error("Chunked mutations cannot execute inside a transaction");

    const memory = this.runtime.database.createMaterializationBudget<unknown>();

    try {
      const result = await this.runtime.database.runMutationChunks<
        T,
        R,
        MutationResult<UpdateResult & DeleteResult, R, TEntity>
      >(
        input,
        options,
        async (chunk, signal) => {
          const result = await execute(chunk, signal);
          return { modifiedCount: 0, deletedCount: 0, ...result } as MutationResult<
            UpdateResult & DeleteResult,
            R,
            TEntity
          >;
        },
        (previous, next) => {
          const total = {
            matchedCount: (previous?.matchedCount ?? 0) + next.matchedCount,
            skippedCount: (previous?.skippedCount ?? 0) + next.skippedCount,
            modifiedCount:
              (previous && "modifiedCount" in previous ? previous.modifiedCount : 0) +
              ("modifiedCount" in next ? next.modifiedCount : 0),
            deletedCount:
              (previous && "deletedCount" in previous ? previous.deletedCount : 0) +
              ("deletedCount" in next ? next.deletedCount : 0),
          };

          if (options.returning === "ids" && "ids" in next && Array.isArray(next.ids)) {
            const ids =
              previous && "ids" in previous && Array.isArray(previous.ids) ? previous.ids : [];

            for (const id of next.ids) {
              memory.add(id);
              ids.push(id);
            }

            return mutationResult(total, options.returning, ids, [] as TEntity[]);
          }

          if (
            options.returning === "entities" &&
            "entities" in next &&
            Array.isArray(next.entities)
          ) {
            const entities =
              previous && "entities" in previous && Array.isArray(previous.entities)
                ? previous.entities
                : [];

            for (const entity of next.entities) {
              memory.add(entity);
              entities.push(entity);
            }

            return mutationResult(total, options.returning, [], entities);
          }

          return total as MutationResult<UpdateResult & DeleteResult, R, TEntity>;
        },
      );

      return (
        result ??
        ({
          matchedCount: 0,
          skippedCount: 0,
          modifiedCount: 0,
          deletedCount: 0,
          ...(options.returning === "ids"
            ? { ids: [] }
            : options.returning === "entities"
              ? { entities: [] }
              : {}),
        } as MutationResult<UpdateResult & DeleteResult, R, TEntity>)
      );
    } finally {
      memory.close();
    }
  }

  public async findById(
    id: PrimaryKeyValue,
    options: Pick<FindOptions<TEntity>, "relations" | "signal" | "lock"> = {},
  ): Promise<TEntity | null> {
    this.runtime.assertUsable();
    if (options.lock) {
      if (!this.runtime.transaction)
        throw new InvalidQueryError("Record locking requires a transaction context");

      await this.runtime.transaction.lockRecord(this.metadata.collection, id, {
        ...options.lock,
        signal: options.signal
          ? AbortSignal.any([options.signal, ...(options.lock.signal ? [options.lock.signal] : [])])
          : options.lock.signal,
      });
    }

    if (this.runtime.transaction) {
      if (
        !options.lock &&
        options.signal &&
        this.runtime.transaction.concurrency === TransactionConcurrency.PESSIMISTIC_WRITE
      )
        await this.runtime.transaction.lockRecord(this.metadata.collection, id, {
          signal: options.signal,
        });

      const document = await this.runtime.transaction.getDocument(this.metadata.collection, id);

      if (!document) return null;

      const entity = this.#entityMapper.hydrate(id, document);
      await this.loadRelations([entity], options.relations, options.signal);

      return entity;
    }

    const page = await this.runtime.database.queryPage(
      {
        collection: this.metadata.collection,
        where: { type: "comparison", field: "$id", operator: "eq", value: id },
        limit: 1,
      },
      { signal: options.signal },
    );

    const row = page.rows[0];
    if (!row) return null;

    const entity = this.#entityMapper.hydrate(row.id, row.document);
    await this.loadRelations([entity], options.relations, options.signal);

    return entity;
  }

  public async findOne(options: FindOptions<TEntity> = {}): Promise<TEntity | null> {
    const rows = await this.queryRows({ ...this.mapFind(options), limit: 1 }, options.signal);
    if (!rows[0]) return null;

    const entity = this.hydrate(rows[0]);
    await this.loadRelations([entity], options.relations, options.signal);

    return entity;
  }

  public async find(options: FindOptions<TEntity> = {}): Promise<readonly TEntity[]> {
    const entities = (await this.queryRows(this.mapFind(options), options.signal)).map((row) =>
      this.hydrate(row),
    );

    await this.loadRelations(entities, options.relations, options.signal);
    return entities;
  }

  public async findPage(options: FindOptions<TEntity>): Promise<FindPage<TEntity>> {
    const page = await this.queryPage(this.mapFind(options), options.signal);
    const items = page.rows.map((row) => this.hydrate(row));

    await this.loadRelations(items, options.relations, options.signal);

    return { items, nextCursor: page.nextCursor };
  }

  public async exists(options: FindOptions<TEntity> = {}): Promise<boolean> {
    return (await this.findOne(options)) != null;
  }

  public async count(
    options: Pick<FindOptions<TEntity>, "where" | "signal"> = {},
  ): Promise<number> {
    const query = this.#queryMapper.map(options);

    let count = 0;
    for await (const _row of this.sourceQuery(query, options.signal)) count++;

    return count;
  }

  public createQueryBuilder(): QueryBuilder<TEntity> {
    this.runtime.assertUsable();

    return new QueryBuilder(
      this.#queryMapper,
      {
        update: (where, changes, options) =>
          this.executeMutation("update", where, changes, options),
        delete: (where, options) => this.executeMutation("delete", where, undefined, options),
        explainMutation: (operation, where, options) =>
          this.explainMutation(operation, where, options),
        queryRows: (query, signal) => this.queryRows(query, signal),
        queryPage: (query, signal) => this.queryPage(query, signal),
        count: async (query, signal) => {
          let count = 0;
          for await (const _row of this.sourceQuery(query, signal)) count++;
          return count;
        },
        hydrate: (row) => this.hydrate(row),
        explain: (query) => this.runtime.database.explain(query),
      },
      this.metadata.collection,
    );
  }

  public relations<K extends Extract<keyof TEntity, string>>(
    property: K,
  ): RelationOperations<TEntity> {
    this.runtime.assertUsable();
    const relation = this.metadata.relationForProperty(property);

    if (!relation) throw new Error(`Unknown relation: ${this.metadata.collection}.${property}`);
    return new RelationOperations(this.metadata, relation, (action) => this.write(action));
  }

  private hydrate(row: QueryRow): TEntity {
    return this.#entityMapper.hydrate(row.id, row.document);
  }

  private loadRelations(
    entities: readonly TEntity[],
    relations?: Relations<TEntity>,
    signal?: AbortSignal,
  ): Promise<readonly TEntity[]> {
    return new RelationLoader(this.metadata, this.runtime).load(entities, relations, signal);
  }

  private mapFind(options: FindOptions<TEntity>): LogicalQuery {
    if (options.lock && !this.runtime.transaction)
      throw new InvalidQueryError("Record locking requires a transaction context");

    const query = this.#queryMapper.map(options);
    if (!query.projection || !options.relations) return query;

    const projection = new Set(query.projection);

    for (const [property, enabled] of Object.entries(options.relations)) {
      if (!enabled) continue;
      const relation = this.metadata.relationForProperty(property);
      if (relation?.owner && relation.foreignKeyField) projection.add(relation.foreignKeyField);
    }

    return { ...query, projection: [...projection] };
  }

  private async queryRows(query: LogicalQuery, signal?: AbortSignal): Promise<readonly QueryRow[]> {
    this.runtime.assertUsable();

    const rows: QueryRow[] = [];
    const memory = this.runtime.database.createMaterializationBudget<QueryRow>();

    try {
      for await (const row of this.sourceQuery(query, signal)) {
        memory.add(row);
        rows.push(row);
      }
    } finally {
      memory.close();
    }

    return rows;
  }

  private queryPage(query: LogicalQuery, signal?: AbortSignal): Promise<QueryPage> {
    this.runtime.assertUsable();
    return this.runtime.transaction
      ? this.runtime.transaction.queryPage(query, { signal })
      : this.runtime.database.queryPage(query, { signal });
  }

  private sourceQuery(query: LogicalQuery, signal?: AbortSignal): AsyncIterable<QueryRow> {
    this.runtime.assertUsable();
    return this.runtime.transaction
      ? this.runtime.transaction.query(query, { signal })
      : this.runtime.database.query(query, { signal });
  }

  private async write(
    action: (transaction: Transaction) => Promise<void> | void,
    signal?: AbortSignal,
  ): Promise<void> {
    try {
      if (this.runtime.transaction) await action(this.runtime.transaction);
      else await this.runtime.database.transaction(action, { signal });
    } catch (cause) {
      if (cause instanceof UniqueIndexViolationError)
        throw new UniqueIndexViolationOrmError(cause.message, cause);
      throw cause;
    }
  }
}
