import type { ExplainResult } from "../query/planner/physical-plan.js";
import type { PrimaryKeyValue } from "../generation/primary-key.js";
import type { DocumentRecord } from "../catalog/collection-schema.js";
import type { QueryPredicate } from "../query/model/query.js";
import type { LockOptions } from "../concurrency/record-lock-manager.js";
import type { QueryRow } from "../query/executor/predicate.js";

export type BatchInput<T> = Iterable<T> | AsyncIterable<T>;
export type DocumentSelector =
  | { readonly id: PrimaryKeyValue; readonly where?: never }
  | { readonly where: QueryPredicate; readonly id?: never };
export type DocumentUpdate = DocumentSelector & { readonly changes: DocumentRecord };
export interface MutationOptions<R extends ReturningMode = "none"> {
  readonly signal?: AbortSignal;
  readonly maxAffectedRows?: number;
  readonly returning?: R;
  readonly lock?: LockOptions;
}
export type ReturningMode = "none" | "ids" | "entities";
export interface BatchMutationOptions<R extends ReturningMode = "none"> extends MutationOptions<R> {
  readonly mode?: "atomic" | "chunked";
  readonly batchSize?: number;
}
export interface UpdateResult {
  readonly matchedCount: number;
  readonly modifiedCount: number;
  readonly skippedCount: number;
}
export interface DeleteResult {
  readonly matchedCount: number;
  readonly deletedCount: number;
  readonly skippedCount: number;
}

export type MutationResult<T, R extends ReturningMode, E = QueryRow> = T &
  (R extends "ids"
    ? { readonly ids: readonly PrimaryKeyValue[] }
    : R extends "entities"
      ? { readonly entities: readonly E[] }
      : object);
export class MultipleRecordsFoundError extends Error {
  public constructor(collection: string) {
    super(`Mutation selector matches multiple records in ${collection}`);
    this.name = "MultipleRecordsFoundError";
  }
}
export class DuplicateMutationTargetError extends Error {
  public constructor() {
    super("Atomic batch selectors overlap");
    this.name = "DuplicateMutationTargetError";
  }
}
export class ChunkedMutationError extends Error {
  public constructor(
    public readonly committedChunks: number,
    public readonly committedOperations: number,
    public readonly committedResult: UpdateResult | DeleteResult,
    cause: unknown,
  ) {
    super(
      "Chunked mutation stopped; prior chunks are committed, inspect cause for the current chunk outcome",
      { cause },
    );
    this.name = "ChunkedMutationError";
  }
}

export function mutationResult<T, R extends ReturningMode, E>(
  counts: T,
  returning: R | undefined,
  ids: readonly PrimaryKeyValue[],
  entities: readonly E[],
): MutationResult<T, R, E> {
  return Object.assign(
    {},
    counts,
    returning === "ids" ? { ids } : returning === "entities" ? { entities } : {},
  ) as MutationResult<T, R, E>;
}

export interface MutationExplainResult extends ExplainResult {
  readonly operation: "update" | "delete";
  readonly collection: string;
  readonly accessPolicy: "require-index";
  readonly accessPath: import("../query/planner/physical-plan.js").PhysicalAccess["type"];
  readonly fullCollectionScan: false;
  readonly fullIndexScan: false;
  readonly lockStrategy?: string;
  readonly limitations?: readonly string[];
}
