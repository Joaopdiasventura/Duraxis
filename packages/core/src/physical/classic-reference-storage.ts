import { randomUUID } from "node:crypto";
import { sha256 } from "../integrity/integrity.js";
import type { StorageKeyManager } from "../security/storage-key-manager.js";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function classicReferences(keys: StorageKeyManager) {
  const prefix = `${keys.namespace}/indexes/nodes/`;
  const pattern = new RegExp(`^${escapeRegex(prefix)}${UUID}-([a-f0-9]{64})$`);

  return Object.freeze({
    objectKey: keys.objectKey.bind(keys),
    segmentedReference: keys.segmentedReference.bind(keys),
    verifyObject: keys.verifyObject.bind(keys),
    validateObjectKey: keys.validateObjectKey.bind(keys),
    commitKey: keys.commitKey.bind(keys),
    validateCommitKey: keys.validateCommitKey.bind(keys),
    verifyCommit: keys.verifyCommit.bind(keys),
    validateIndexNodeKey: keys.validateIndexNodeKey.bind(keys),
    nodePrefix: prefix,
    validateNodeReference(ref: string): void {
      if (!pattern.test(ref)) throw new Error("Invalid or foreign B+tree node reference");
    },
    nodeDigest: (ref: string): string => pattern.exec(ref)![1]!,
    nodeReference: (bytes: Uint8Array): string => `${prefix}${randomUUID()}-${sha256(bytes)}`,
  });
}
