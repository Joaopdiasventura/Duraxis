import type { BatchInput } from "./mutation.types.js";

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(signal.reason);
    };

    signal.addEventListener("abort", abort, { once: true });

    if (signal.aborted) abort();

    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}

export async function* iterateBatchInput<T>(
  input: BatchInput<T>,
  signal?: AbortSignal,
): AsyncIterable<T> {
  signal?.throwIfAborted();
  const iterator =
    Symbol.asyncIterator in Object(input)
      ? (input as AsyncIterable<T>)[Symbol.asyncIterator]()
      : (input as Iterable<T>)[Symbol.iterator]();

  let complete = false;

  try {
    while (true) {
      signal?.throwIfAborted();

      const next = await abortable(
        Promise.resolve().then(() => iterator.next()),
        signal,
      );

      if (next.done) {
        complete = true;
        return;
      }

      yield next.value;
    }
  } finally {
    if (!complete && iterator.return) {
      try {
        const closing = Promise.resolve(iterator.return());

        if (signal?.aborted) void closing.catch(() => {});
        else await closing;
      } catch (error) {
        if (!signal?.aborted) throw error;
      }
    }
  }
}
