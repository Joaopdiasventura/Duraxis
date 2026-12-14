import type {
  decodeIdempotency,
  encodeIdempotency,
  decodeSequences,
} from "./classic-ledger-storage.js";

import type { encodeOwnership, decodeOwnership } from "./classic-ownership-storage.js";
import type { encodeOutcome, decodeOutcome } from "./classic-outcome-storage.js";
import type { DocumentRecord } from "../catalog/collection-schema.js";
import type { RecordDirectory, FieldSegment } from "../catalog/segmented-record.js";
import type { BPlusTreeNode } from "../indexes/bptree/bptree-node.js";
import type { BPlusTreeOptions } from "../indexes/bptree/bptree.js";
import type {
  encodeManifest,
  decodeManifest,
  encodeControlHead,
  decodeControlHead,
} from "./classic-manifest-storage.js";
import type { encodeCommitRecord, decodeCommitRecord } from "./classic-commit-storage.js";
import type {
  encodeStatistics,
  decodeStatistics,
} from "../query/statistics/statistics-persistence.js";
import type { StorageKeyManager } from "../security/storage-key-manager.js";

export interface RecordStorageStrategy {
  readonly maxDirectoryBytes: number;
  readonly headerBytes: number;
  directoryByteLength(data: Uint8Array): number;
  decode(bytes: Uint8Array, maxBytes?: number): DocumentRecord;
  isSegmented(data: Uint8Array): boolean;
  encodeForStorage(data: Uint8Array, segmented: boolean): Uint8Array;
  decodeDirectory(data: Uint8Array): RecordDirectory;
  fieldOffset(directory: RecordDirectory, field: FieldSegment): number;
  decodeField(data: Uint8Array, digest: string): unknown;
}

export interface IndexPageCodec {
  readonly maxBytes: number;
  encode(node: BPlusTreeNode): Uint8Array;
  decode(bytes: Uint8Array): BPlusTreeNode;
  measure(node: BPlusTreeNode): number;
  cloneForStaging(node: BPlusTreeNode): BPlusTreeNode;
}

export interface IndexPagePolicy {
  readonly maxKeys: number;
  readonly maxNodeBytes: number;
}

export interface IndexStorageStrategy {
  readonly pages: IndexPageCodec;
  resolvePagePolicy(options?: BPlusTreeOptions): IndexPagePolicy;
}

export interface MetadataStorageStrategy {
  readonly decodeIdempotency: typeof decodeIdempotency;
  readonly encodeIdempotency: typeof encodeIdempotency;
  readonly decodeSequences: typeof decodeSequences;
  readonly encodeOwnership: typeof encodeOwnership;
  readonly decodeOwnership: typeof decodeOwnership;
  readonly encodeOutcome: typeof encodeOutcome;
  readonly decodeOutcome: typeof decodeOutcome;
  readonly encodeManifest: typeof encodeManifest;
  readonly decodeManifest: typeof decodeManifest;
  readonly encodeControlHead: typeof encodeControlHead;
  readonly decodeControlHead: typeof decodeControlHead;
  readonly encodeCommitRecord: typeof encodeCommitRecord;
  readonly decodeCommitRecord: typeof decodeCommitRecord;
  readonly encodeStatistics: typeof encodeStatistics;
  readonly decodeStatistics: typeof decodeStatistics;
}

export interface PhysicalReferenceStrategy extends Pick<
  StorageKeyManager,
  | "objectKey"
  | "segmentedReference"
  | "verifyObject"
  | "validateObjectKey"
  | "commitKey"
  | "validateCommitKey"
  | "verifyCommit"
  | "validateIndexNodeKey"
> {
  readonly nodePrefix: string;
  validateNodeReference(ref: string): void;
  nodeDigest(ref: string): string;
  nodeReference(bytes: Uint8Array): string;
}

export interface PhysicalStorageStrategy {
  readonly id: "classic-v1";
  readonly records: RecordStorageStrategy;
  readonly indexes: IndexStorageStrategy;
  readonly metadata: MetadataStorageStrategy;
  readonly references: PhysicalReferenceStrategy;
}
