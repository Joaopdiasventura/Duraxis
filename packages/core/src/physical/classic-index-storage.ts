import { encodeNode, decodeNode, nodeSize } from "../indexes/bptree/bptree-codec.js";
import type { BPlusTreeNode } from "../indexes/bptree/bptree-node.js";
import type { BPlusTreeOptions } from "../indexes/bptree/bptree.js";

const MAX_KEYS = 32;
const MAX_NODE_BYTES = 64 * 1024;

export const classicIndexes = Object.freeze({
  pages: Object.freeze({
    encode: encodeNode,
    decode: decodeNode,
    measure: nodeSize,
    cloneForStaging: (node: BPlusTreeNode) =>
      JSON.parse(Buffer.from(encodeNode(node)).toString("utf8")),
    maxBytes: MAX_NODE_BYTES,
  }),
  resolvePagePolicy(options: BPlusTreeOptions = {}) {
    const maxKeys = options.maxKeys ?? MAX_KEYS;
    const maxNodeBytes = options.maxNodeBytes ?? MAX_NODE_BYTES;

    if (!Number.isSafeInteger(maxKeys) || maxKeys < 3 || maxKeys > 4096)
      throw new Error("Invalid B+tree maximum key count");

    if (!Number.isSafeInteger(maxNodeBytes) || maxNodeBytes < 2048 || maxNodeBytes > MAX_NODE_BYTES)
      throw new Error("Invalid B+tree page byte limit");

    return { maxKeys, maxNodeBytes };
  },
});
