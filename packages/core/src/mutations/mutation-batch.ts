import { iterateBatchInput } from "./batch-input.js";
import { estimateBytes, type ResourceScope } from "../resources/resource-manager.js";
import {
  ChunkedMutationError,
  type BatchInput,
  type BatchMutationOptions,
  type UpdateResult,
  type DeleteResult,
  type ReturningMode,
} from "./mutation.types.js";

export async function consumeMutationChunks<
  T,
  R extends ReturningMode,
  Result extends UpdateResult | DeleteResult,
>(
  input: BatchInput<T>,
  options: BatchMutationOptions<R>,
  resources: ResourceScope,
  execute: (chunk: readonly T[]) => Promise<Result>,
  merge: (previous: Result | undefined, next: Result) => Result,
): Promise<Result | undefined> {
  const size = options.batchSize ?? 256;

  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError("Invalid batchSize");

  let chunk: T[] = [],
    bytes = 0,
    committedOperations = 0;

  let accumulated: Result | undefined;
  let committedChunks = 0;

  const total = { matchedCount: 0, skippedCount: 0, modifiedCount: 0, deletedCount: 0 };

  const memory = resources.reserve({});
  const resultMemory = resources.reserve({});

  let resultBytes = 0;

  const flush = async () => {
    options.signal?.throwIfAborted();
    const result = await execute(chunk);
    committedOperations += chunk.length;
    committedChunks++;
    total.matchedCount += result.matchedCount;
    total.skippedCount += result.skippedCount;
    total.modifiedCount += "modifiedCount" in result ? result.modifiedCount : 0;
    total.deletedCount += "deletedCount" in result ? result.deletedCount : 0;
    accumulated = merge(accumulated, result);
    resultBytes = estimateBytes(accumulated);
    resultMemory.resize({ workingBytes: resultBytes });
    chunk = [];
    bytes = 0;
    memory.resize({});
  };

  try {
    for await (const value of iterateBatchInput(input, options.signal)) {
      options.signal?.throwIfAborted();

      memory.resize({ workingBytes: (bytes += estimateBytes(value) + 64) });

      chunk.push(value);

      if (chunk.length === size) await flush();
    }

    if (chunk.length) await flush();
    
    return accumulated;
  } catch (cause) {
    throw new ChunkedMutationError(committedChunks, committedOperations, total, cause);
  } finally {
    memory.release();
    resultMemory.release();
  }
}
