import type { PrimaryKeyValue } from "../generation/primary-key.js";
import type { LockOptions } from "../concurrency/record-lock-manager.js";
export const MUTATION_LOCKS = Symbol("mutation ownership runtime");
export type MutationLocks = (
  collection: string,
  ids: readonly PrimaryKeyValue[],
  options: LockOptions,
) => Promise<readonly PrimaryKeyValue[]>;
