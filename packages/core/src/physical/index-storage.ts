import type { IndexStorageStrategy } from "./contracts/index-storage-strategy.js";
import type { BPlusTreeNodeIO } from "../indexes/bptree/bptree-node.js";
const representation = Symbol("duraxis.physical.indexes");
type PhysicalNodeIO = BPlusTreeNodeIO & { readonly [representation]?: IndexStorageStrategy };
export function tryIndexStorage(nodes: BPlusTreeNodeIO): IndexStorageStrategy | undefined {
  return (nodes as PhysicalNodeIO)[representation];
}
export function indexStorage(nodes: BPlusTreeNodeIO): IndexStorageStrategy {
  const indexes = tryIndexStorage(nodes);
  if (!indexes) throw new Error("Missing physical index storage context");
  return indexes;
}
export function bindIndexStorage(nodes: BPlusTreeNodeIO, indexes: IndexStorageStrategy): void {
  Object.defineProperty(nodes, representation, { value: indexes });
}
