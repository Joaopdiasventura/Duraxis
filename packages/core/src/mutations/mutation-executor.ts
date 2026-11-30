import { iterateBatchInput } from "./batch-input.js";
import {
  primaryIdentity,
  PrimaryKeyCodec,
  type PrimaryKeyValue,
} from "../generation/primary-key.js";
import {
  primaryType,
  type CollectionDefinition,
  type DocumentRecord,
} from "../catalog/collection-schema.js";
import { evaluatePredicate, type QueryRow } from "../query/executor/predicate.js";
import type { LogicalQuery } from "../query/model/query.js";
import {
  estimateBytes,
  ResourceExhaustedError,
  type ResourceScope,
} from "../resources/resource-manager.js";
import {
  MultipleRecordsFoundError,
  DuplicateMutationTargetError,
  type BatchInput,
  type DocumentUpdate,
  type DocumentSelector,
  type MutationOptions,
  type ReturningMode,
  type MutationResult,
  type UpdateResult,
  type DeleteResult,
} from "./mutation.types.js";

export interface MutationHost {
  readonly schema: CollectionDefinition;
  readonly resources: ResourceScope;
  readonly maxCandidates: number;
  readonly signal: AbortSignal;
  query(query: LogicalQuery): AsyncIterable<QueryRow>;
  selectionComplete(): void;
  get(id: PrimaryKeyValue): Promise<DocumentRecord | null>;
  lock(ids: readonly PrimaryKeyValue[]): Promise<readonly PrimaryKeyValue[]>;
  update(id: PrimaryKeyValue, changes: DocumentRecord, previous: DocumentRecord): Promise<QueryRow>;
  delete(id: PrimaryKeyValue): void;
}

export async function executeMutation<R extends ReturningMode>(
  host: MutationHost,
  operations: BatchInput<DocumentSelector | DocumentUpdate>,
  update: boolean,
  many: boolean,
  deduplicate: boolean,
  options: MutationOptions<R>,
): Promise<MutationResult<UpdateResult & DeleteResult, R>> {
  if (options.returning !== undefined && !["none", "ids", "entities"].includes(options.returning))
    throw new Error("Invalid returning mode");

  if (
    options.maxAffectedRows !== undefined &&
    (!Number.isSafeInteger(options.maxAffectedRows) || options.maxAffectedRows < 0)
  )
    throw new Error("Invalid maxAffectedRows");

  const check = () => {
    host.signal.throwIfAborted();
    options.signal?.throwIfAborted();
  };

  const memory = host.resources.reserve({});

  const targets = new Map<
    string,
    { id: PrimaryKeyValue; changes?: DocumentRecord; where?: DocumentSelector["where"] }
  >();

  let bytes = 0,
    examined = 0,
    inputs = 0;

  const add = (id: PrimaryKeyValue, operation: DocumentSelector | DocumentUpdate) => {
    id = PrimaryKeyCodec.normalize(primaryType(host.schema), id);

    const key = primaryIdentity(id);

    if (targets.has(key)) {
      if (!deduplicate) throw new DuplicateMutationTargetError();
      return;
    }

    if (targets.size >= host.maxCandidates)
      throw new ResourceExhaustedError("selectionCandidates", host.maxCandidates);

    const changes = "changes" in operation ? structuredClone(operation.changes) : undefined;

    memory.resize({ workingBytes: (bytes += estimateBytes([id, changes, operation.where]) + 128) });

    targets.set(key, {
      id,
      changes,
      where: operation.where ? structuredClone(operation.where) : undefined,
    });
  };

  try {
    for await (const source of iterateBatchInput(operations, host.signal)) {
      check();

      if (source && typeof source === "object") {
        for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(source)))
          if (!("value" in descriptor)) throw new TypeError("Selector accessors are not supported");

        if ("changes" in source && source.changes && typeof source.changes === "object")
          for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(source.changes)))
            if (!("value" in descriptor))
              throw new TypeError("Document accessors are not supported");
      }

      const operation = structuredClone(source);

      if (++inputs > host.maxCandidates)
        throw new ResourceExhaustedError("batchInputOperations", host.maxCandidates);

      if (
        !operation ||
        typeof operation !== "object" ||
        Object.hasOwn(operation, "id") === Object.hasOwn(operation, "where")
      )
        throw new TypeError("Selector requires exactly one of id or where");

      if (
        update &&
        (!("changes" in operation) ||
          !operation.changes ||
          typeof operation.changes !== "object" ||
          Array.isArray(operation.changes))
      )
        throw new TypeError("Update requires changes");

      if (Object.hasOwn(operation, "id")) {
        const id = PrimaryKeyCodec.normalize(primaryType(host.schema), operation.id);

        if (++examined > host.maxCandidates)
          throw new ResourceExhaustedError("selectionCandidates", host.maxCandidates);

        add(id, operation);
      } else {
        if (!operation.where) throw new TypeError("Predicate required");

        let found = 0;

        for await (const row of host.query({
          collection: host.schema.name,
          where: operation.where,
          accessPolicy: "require-index",
          ...(!many ? { limit: 2 } : {}),
        })) {
          check();

          if (++examined > host.maxCandidates)
            throw new ResourceExhaustedError("selectionCandidates", host.maxCandidates);

          if (!many && ++found > 1) throw new MultipleRecordsFoundError(host.schema.name);

          add(row.id, operation);
        }
      }
    }

    const direct: PrimaryKeyValue[] = [];

    const resolveDirect = async () => {
      const existing = new Set<string>();

      for await (const row of host.query({
        collection: host.schema.name,
        accessPolicy: "require-index",
        where: { type: "in", field: "$id", values: direct },
      }))
        existing.add(primaryIdentity(row.id));

      for (const id of direct)
        if (!existing.has(primaryIdentity(id))) targets.delete(primaryIdentity(id));

      direct.length = 0;
    };

    for (const target of targets.values())
      if (!target.where) {
        direct.push(target.id);
        if (direct.length === 32) await resolveDirect();
      }

    if (direct.length) await resolveDirect();

    memory.resize({ workingBytes: bytes + targets.size * 16 + 2048 });

    const sorted = [...targets.values()].sort((a, b) =>
      primaryIdentity(a.id).localeCompare(primaryIdentity(b.id)),
    );

    host.selectionComplete();

    let matchedCount = 0,
      modifiedCount = 0,
      deletedCount = 0,
      skippedCount = 0;

    const ids: PrimaryKeyValue[] = [];
    const entities: QueryRow[] = [];

    let resultBytes = 0;
    const resultMemory = host.resources.reserve({});

    try {
      for (let offset = 0; offset < sorted.length; offset += 32) {
        check();

        const group = sorted.slice(offset, offset + 32);

        const granted = new Set(
          (await host.lock(group.map((item) => item.id))).map(primaryIdentity),
        );

        for (const target of group) {
          check();

          if (!granted.has(primaryIdentity(target.id))) {
            matchedCount++;
            skippedCount++;

            if (matchedCount > (options.maxAffectedRows ?? host.maxCandidates))
              throw new ResourceExhaustedError(
                "maxAffectedRows",
                options.maxAffectedRows ?? host.maxCandidates,
              );

            continue;
          }

          const previous = await host.get(target.id);

          if (
            !previous ||
            (target.where && !evaluatePredicate(host.schema, previous, target.where, target.id))
          )
            continue;

          matchedCount++;

          if (matchedCount > (options.maxAffectedRows ?? host.maxCandidates))
            throw new ResourceExhaustedError(
              "maxAffectedRows",
              options.maxAffectedRows ?? host.maxCandidates,
            );

          let row: QueryRow = { id: target.id, document: previous };

          if (update) {
            row = await host.update(target.id, target.changes!, previous);
            if (JSON.stringify(row.document) !== JSON.stringify(previous)) modifiedCount++;
          } else {
            host.delete(target.id);
            deletedCount++;
          }

          if (options.returning === "ids" || options.returning === "entities") {
            const value = options.returning === "ids" ? row.id : row;

            resultBytes += estimateBytes(value);

            resultMemory.resize({
              resultRows: ids.length + entities.length + 1,
              resultBytes,
              workingBytes: resultBytes,
            });

            if (options.returning === "ids") ids.push(row.id);
            else entities.push(row);
          }
        }
      }

      const result = { matchedCount, modifiedCount, deletedCount, skippedCount };

      return (
        options.returning === "ids"
          ? { ...result, ids }
          : options.returning === "entities"
            ? { ...result, entities }
            : result
      ) as MutationResult<UpdateResult & DeleteResult, R>;
    } finally {
      resultMemory.release();
    }
  } finally {
    memory.release();
  }
}
