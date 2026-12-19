import type { BPlusTreeOptions } from "../../indexes/bptree/bptree-node.js";
import type { IndexPagePolicy } from "./index-storage-strategy.js";

export interface PhysicalReferenceStrategy {
  readonly auxiliaryPrefixes?: readonly string[];
  validateAuxiliary?(reference: string): void;
  verifyAuxiliary?(reference: string, bytes: Uint8Array): void;
  encodeObjectReference(reference: string): Uint8Array;
  decodeObjectReference(bytes: Uint8Array): string;
  readonly manifestKey: string;
  readonly statisticsKey: string;
  readonly objectPrefix: string;
  readonly commitPrefix: string;
  readonly indexNodePrefix: string;
  readonly nodePrefix: string;
  objectKey(bytes: Uint8Array): string;
  validateObjectKey(reference: string): void;
  verifyObject(reference: string, bytes: Uint8Array): void;
  commitKey(id: string, bytes: Uint8Array): string;
  validateCommitKey(reference: string): void;
  verifyCommit(reference: string, bytes: Uint8Array): void;
  validateIndexNodeKey(reference: string): void;
  validateNodeReference(reference: string): void;
  nodeDigest(reference: string): string;
  nodeReference(bytes: Uint8Array, policy?: BPlusTreeOptions): string;
  nodePolicy?(reference: string): IndexPagePolicy;
}
