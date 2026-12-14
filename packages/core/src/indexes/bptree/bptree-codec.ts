// Historical codec entry point. Tree algorithms import bptree-keys directly.
export * from "./bptree-keys.js";
export {
  MAX_NODE_BYTES,
  encodeNode,
  decodeNode,
  nodeSize,
} from "../../physical/compatibility/page-codecs.js";
