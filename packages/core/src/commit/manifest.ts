import { StorageKeyManager } from "../security/storage-key-manager.js";

export { MAX_MANIFEST_BYTES } from "../physical/compatibility/metadata-codecs.js";

export const MANIFEST_KEY = "__duraxis/v1/manifest";
export { emptyManifest } from "./metadata-models.js";
export type { Manifest, Snapshot, AtomicControlHead } from "./metadata-models.js";
import type { Manifest, AtomicControlHead } from "./metadata-models.js";
export function encodeManifest(manifest: Manifest, keys = new StorageKeyManager()): Uint8Array {
  return keys.physical.metadata.encodeManifest(manifest);
}
export function decodeManifest(bytes: Uint8Array, keys = new StorageKeyManager()): Manifest {
  return keys.physical.metadata.decodeManifest(bytes);
}
export function encodeControlHead(
  head: AtomicControlHead,
  keys = new StorageKeyManager(),
): Uint8Array {
  return keys.physical.metadata.encodeControlHead(head);
}
export function decodeControlHead(
  bytes: Uint8Array,
  keys = new StorageKeyManager(),
): AtomicControlHead {
  return keys.physical.metadata.decodeControlHead(bytes);
}
