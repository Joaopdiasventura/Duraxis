import type { CollectionDefinition } from "../catalog/collection-schema.js";
import { StorageKeyManager } from "../security/storage-key-manager.js";
import {
  encodeManifest as encodeClassicManifest,
  decodeManifest as decodeClassicManifest,
  encodeControlHead as encodeClassicControlHead,
  decodeControlHead as decodeClassicControlHead,
} from "../physical/classic-manifest-storage.js";
export { MAX_MANIFEST_BYTES } from "../physical/classic-manifest-storage.js";

export const MANIFEST_KEY = "__duraxis/v1/manifest";
export interface Manifest {
  readonly format: 1;
  readonly transactionId: string;
  readonly commitHead: string | null;
  readonly primaryRoot: string | null;
  readonly indexRoots: ReadonlyMap<string, string | null>;
  readonly catalog: ReadonlyMap<string, CollectionDefinition>;
}

export interface Snapshot {
  readonly manifest: Manifest;
  readonly storageVersion: string | null;
}

export function emptyManifest(): Manifest {
  return {
    format: 1,
    transactionId: "",
    commitHead: null,
    primaryRoot: null,
    indexRoots: new Map(),
    catalog: new Map(),
  };
}

export interface AtomicControlHead {
  readonly format: 1;
  readonly controlRevision: string;
  readonly dataGeneration: string;
  readonly manifest: Record<string, unknown>;
  readonly lockRoot: string | null;
  readonly leaseRoot: string | null;
  readonly fencingSequence: string;
  readonly outcomeRoot: string | null;
}

export function encodeManifest(manifest: Manifest, keys = new StorageKeyManager()): Uint8Array {
  return encodeClassicManifest(manifest, keys);
}
export function decodeManifest(bytes: Uint8Array, keys = new StorageKeyManager()): Manifest {
  return decodeClassicManifest(bytes, keys);
}
export function encodeControlHead(
  head: AtomicControlHead,
  keys = new StorageKeyManager(),
): Uint8Array {
  return encodeClassicControlHead(head, keys);
}
export function decodeControlHead(
  bytes: Uint8Array,
  keys = new StorageKeyManager(),
): AtomicControlHead {
  return decodeClassicControlHead(bytes, keys);
}
