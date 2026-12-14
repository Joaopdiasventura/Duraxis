import { encodeNode, decodeNode, nodeSize, MAX_NODE_BYTES } from "./page-codec.js";
import { resolveClassicPagePolicy } from "../policies/page-policy.js";
import type { BPlusTreeNode } from "../../../../indexes/bptree/bptree-node.js";

export const classicIndexes = Object.freeze({
  pages: Object.freeze({
    encode: encodeNode,
    decode: decodeNode,
    measure: nodeSize,
    maxBytes: MAX_NODE_BYTES,
    cloneForStaging: (node: BPlusTreeNode): BPlusTreeNode =>
      JSON.parse(Buffer.from(encodeNode(node)).toString("utf8")),
  }),
  resolvePagePolicy: resolveClassicPagePolicy,
});
