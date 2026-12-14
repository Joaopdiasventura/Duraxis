import type { BPlusTreeNode } from "../../indexes/bptree/bptree-node.js";
import type { BPlusTreeOptions } from "../../indexes/bptree/bptree-node.js";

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
