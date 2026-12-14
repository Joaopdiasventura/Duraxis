import { classicIndexes } from "./classic-index-storage.js";
import type { IndexStorageStrategy } from "./physical-storage-strategy.js";
import type { BPlusTreeNodeIO } from "../indexes/bptree/bptree-node.js";

const representation = Symbol("duraxis.physical.indexes");

type PhysicalNodeIO = BPlusTreeNodeIO & { readonly [representation]?: IndexStorageStrategy };

export function indexStorage(nodes: BPlusTreeNodeIO): IndexStorageStrategy {
  return (nodes as PhysicalNodeIO)[representation] ?? classicIndexes;
}

export function bindIndexStorage(nodes: BPlusTreeNodeIO, indexes: IndexStorageStrategy): void {
  Object.defineProperty(nodes, representation, { value: indexes });
}
