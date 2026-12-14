import type { StorageDriver } from "@duraxis/storage";
import type { StorageKeyManager } from "../security/storage-key-manager.js";
export { encodeCommitRecord } from "../physical/classic-commit-storage.js";
export interface CommitRecord {
  readonly format: 1;
  readonly transactionId: string;
  readonly previous: string | null;
}
export async function readCommitRecord(
  storage: StorageDriver,
  keys: StorageKeyManager,
  key: string,
): Promise<CommitRecord> {
  keys.validateCommitKey(key);
  const object = await storage.get(key, { maxBytes: 2048 });
  if (!object) throw new Error(`Missing commit record: ${key}`);
  keys.verifyCommit(key, object.data);
  return keys.physical.metadata.decodeCommitRecord(object.data, keys, key);
}
