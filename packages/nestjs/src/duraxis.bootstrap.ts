import { AsyncLocalStorage } from "node:async_hooks";
import type { DuraxisNestConnection } from "./duraxis.connection.js";

interface BootstrapScope {
  failed: boolean;
  readonly pending: Set<Promise<DuraxisNestConnection>>;
}
const bootstrap = new AsyncLocalStorage<BootstrapScope>();

/** Internal registration also covers providers that finish after another provider fails. */
export function trackBootstrapConnection(
  creation: Promise<DuraxisNestConnection>,
): Promise<DuraxisNestConnection> {
  const scope = bootstrap.getStore();
  if (!scope) return creation;
  const tracked = creation.then(async (connection) => {
    if (scope.failed) {
      await connection.close();
      throw new Error("Duraxis bootstrap already failed");
    }
    return connection;
  });
  scope.pending.add(creation);
  // Nest may stop awaiting parallel provider initialization after the first failure.
  void tracked.catch(() => undefined);
  return tracked;
}

/** Wrap NestFactory.create/init/listen with abortOnError:false to clean up failed bootstraps. */
export function withDuraxisBootstrap<T>(callback: () => Promise<T>): Promise<T> {
  return bootstrap.run({ failed: false, pending: new Set() }, async () => {
    const scope = bootstrap.getStore()!;
    try {
      const result = await callback();
      scope.pending.clear();
      return result;
    } catch (cause) {
      scope.failed = true;
      const failures: unknown[] = [];
      // A pending connection may still be initializing when an unrelated provider rejects.
      for (const pending of scope.pending) {
        try {
          const connection = await pending;
          await connection.close();
        } catch (cleanup) {
          // Creation failures include their own initialization cleanup; preserve them alongside the trigger.
          if (cleanup !== cause) failures.push(cleanup);
        }
      }
      scope.pending.clear();
      if (failures.length)
        throw new AggregateError([cause, ...failures], "Nest bootstrap and Duraxis cleanup failed");
      throw cause;
    }
  });
}
