import type {
  IndexStorageStrategy,
  IndexPagePolicy,
} from "../../contracts/index-storage-strategy.js";
import { bounded } from "./binary.js";
import { adaptivePages } from "./pages.js";
import type { BPlusTreeOptions } from "../../../indexes/bptree/bptree-node.js";

export function createBinaryIndexes(policy: IndexPagePolicy): IndexStorageStrategy {
  bounded(policy.maxKeys, 4096);
  bounded(policy.maxNodeBytes, adaptivePages.maxBytes);

  if (policy.maxKeys < 3 || policy.maxNodeBytes < 256)
    throw new Error("Invalid APSE fixed page policy");

  const captured = Object.freeze({ maxKeys: policy.maxKeys, maxNodeBytes: policy.maxNodeBytes });

  return Object.freeze({
    pages: adaptivePages,
    resolvePagePolicy(options: BPlusTreeOptions = {}) {
      if (
        (options.maxKeys !== undefined && options.maxKeys !== captured.maxKeys) ||
        (options.maxNodeBytes !== undefined && options.maxNodeBytes !== captured.maxNodeBytes)
      )
        throw new Error("APSE page policy override conflicts with root policy");

      return captured;
    },
  });
}
