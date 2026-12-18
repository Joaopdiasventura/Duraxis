import { POLICY_BYTES, decodePagePolicy } from "./page-policy.js";
import type { IndexPageCodec } from "../../contracts/index-storage-strategy.js";
import { BPlusTreeCapacityError, type BPlusTreeNode } from "../../../indexes/bptree/bptree-node.js";
import {
  decodeIndexKey,
  decodeIndexValue,
  encodeIndexKey,
  encodeIndexValue,
  validateNode,
} from "../../../indexes/bptree/bptree-keys.js";
import {
  BinaryReader,
  BinaryWriter,
  bounded,
  frame,
  stringSize,
  unframe,
  varintSize,
} from "./binary.js";

const MAX_PAGE_BYTES = 1024 * 1024;
const NODE_SUFFIX = "/adaptive/v1/indexes/nodes/";

function referencePrefix(children: readonly string[]): string | undefined {
  const first = children[0]!;
  const prefix = first.slice(0, -91);

  if (
    !prefix.endsWith(NODE_SUFFIX) ||
    Buffer.byteLength(prefix.slice(0, -NODE_SUFFIX.length)) > 256 ||
    !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/$/.test(prefix)
  )
    return undefined;

  return children.every(
    (key) => key.startsWith(prefix) && /^[A-Za-z0-9_-]{91}$/.test(key.slice(prefix.length)),
  )
    ? prefix
    : undefined;
}

function payloadSize(node: BPlusTreeNode): number {
  validateNode(node);

  let size = 1 + varintSize(node.keys.length);

  for (const key of node.keys) {
    const length = key.length / 2;
    size += varintSize(length) + length;
  }

  if (node.type === "leaf")
    for (const value of node.values) {
      const length =
        (value.length / 4) * 3 - (value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0);
      size += varintSize(length) + length;
    }
  else {
    const prefix = referencePrefix(node.children);

    size += 1;

    if (prefix) size += stringSize(prefix) + node.children.length * (48 + POLICY_BYTES);
    else for (const reference of node.children) size += stringSize(reference);
  }

  if (size + 48 > MAX_PAGE_BYTES) throw new BPlusTreeCapacityError();
  bounded(size + 48, MAX_PAGE_BYTES);

  return size;
}

export const adaptivePages: IndexPageCodec = Object.freeze({
  maxBytes: MAX_PAGE_BYTES,
  measure: (node: BPlusTreeNode) => payloadSize(node) + 48,
  encode(node: BPlusTreeNode) {
    const writer = new BinaryWriter(payloadSize(node));

    writer.u8(node.type === "leaf" ? 0 : 1);
    writer.varint(node.keys.length);

    for (const key of node.keys) {
      const bytes = decodeIndexKey(key);

      writer.varint(bytes.length);
      writer.bytes(bytes);
    }

    if (node.type === "leaf")
      for (const value of node.values) {
        const bytes = decodeIndexValue(value);

        writer.varint(bytes.length);
        writer.bytes(bytes);
      }
    else {
      const prefix = referencePrefix(node.children);

      writer.u8(prefix ? 1 : 0);

      if (prefix) {
        writer.string(prefix);

        for (const key of node.children)
          writer.bytes(Buffer.from(key.slice(prefix.length), "base64url"));
      } else for (const reference of node.children) writer.string(reference);
    }

    return frame("DBP1", writer.finish());
  },
  decode(bytes: Uint8Array): BPlusTreeNode {
    bounded(bytes.length, MAX_PAGE_BYTES);

    const reader = new BinaryReader(unframe("DBP1", bytes));
    const type = reader.u8(),
      count = reader.varint(4096);

    if (type > 1) throw new Error("Invalid APSE page type");

    const keys: string[] = [],
      values: string[] = [],
      children: string[] = [];

    for (let i = 0; i < count; i++) keys.push(encodeIndexKey(reader.bytes(reader.varint(1024))));

    if (type === 0)
      for (let i = 0; i < count; i++)
        values.push(encodeIndexValue(reader.bytes(reader.varint(256 * 1024))));
    else {
      const mode = reader.u8();

      if (mode === 1) {
        const prefix = reader.string();

        for (let i = 0; i <= count; i++)
          children.push(
            prefix + Buffer.from(reader.bytes(48 + POLICY_BYTES)).toString("base64url"),
          );

        if (referencePrefix(children) !== prefix)
          throw new Error("Invalid APSE compact reference prefix");
      } else if (mode === 0) {
        for (let i = 0; i <= count; i++) children.push(reader.string());

        if (referencePrefix(children)) throw new Error("Noncanonical APSE page references");
      } else throw new Error("Invalid APSE page reference encoding");
    }

    reader.end();

    const node: BPlusTreeNode =
      type === 0 ? { type: "leaf", keys, values } : { type: "internal", keys, children };

    validateNode(node);

    return node;
  },
  cloneForStaging(node: BPlusTreeNode): BPlusTreeNode {
    validateNode(node);
    return node.type === "leaf"
      ? { type: "leaf", keys: [...node.keys], values: [...node.values] }
      : { type: "internal", keys: [...node.keys], children: [...node.children] };
  },
});
