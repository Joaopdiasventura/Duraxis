import { classicIndexes } from "../strategies/classic/indexes/index-storage.js";
import { tryIndexStorage } from "../index-storage.js";
import type { BPlusTreeNodeIO } from "../../indexes/bptree/bptree-node.js";

export function legacyIndexStorage(nodes: BPlusTreeNodeIO) {
  return tryIndexStorage(nodes) ?? classicIndexes;
}
