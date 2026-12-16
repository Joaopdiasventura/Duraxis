import { types } from "node:util";
import {
  BinaryReader,
  BinaryWriter,
  bounded,
  MAX_BINARY_DEPTH,
  MAX_BINARY_ITEMS,
  stringSize,
  varintSize,
} from "./binary.js";

function inspect(
  value: unknown,
  visit: (value: unknown, keys?: readonly string[]) => void,
  depth = 0,
  ancestors = new Set<object>(),
): void {
  if (depth > MAX_BINARY_DEPTH) throw new Error("APSE value depth exceeded");

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    visit(value);
    return;
  }

  if (typeof value !== "object" || types.isProxy(value) || ancestors.has(value))
    throw new Error("Invalid APSE logical value");

  const array = Array.isArray(value);

  if (
    !array &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw new Error("APSE requires normalized JSON values");

  const keys = Object.keys(value).sort();

  bounded(keys.length, MAX_BINARY_ITEMS);

  if (
    Object.getOwnPropertySymbols(value).length ||
    (array &&
      (keys.length !== value.length ||
        keys.some((key) => !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)))
  )
    throw new Error("Invalid APSE array/object properties");

  for (const key of keys)
    if (!("value" in Object.getOwnPropertyDescriptor(value, key)!))
      throw new Error("APSE accessor values are unsupported");

  visit(value, keys);

  ancestors.add(value);

  if (array) for (const child of value) inspect(child, visit, depth + 1, ancestors);
  else
    for (const key of keys)
      inspect((value as Record<string, unknown>)[key], visit, depth + 1, ancestors);

  ancestors.delete(value);
}

export function encodeValue(value: unknown): Uint8Array {
  let size = 0,
    items = 0;

  inspect(value, (item, keys) => {
    bounded(++items, MAX_BINARY_ITEMS);
    size = bounded(
      size +
        (item === null || typeof item === "boolean"
          ? 1
          : typeof item === "number"
            ? 9
            : typeof item === "string"
              ? 1 + stringSize(item)
              : 1 +
                varintSize(keys!.length) +
                (Array.isArray(item)
                  ? 0
                  : keys!.reduce((n, key) => bounded(n + stringSize(key)), 0))),
    );
  });

  const writer = new BinaryWriter(size);

  inspect(value, (item, keys) => {
    if (item === null) writer.u8(0);
    else if (item === false) writer.u8(1);
    else if (item === true) writer.u8(2);
    else if (typeof item === "number") {
      writer.u8(3);
      writer.f64(item);
    } else if (typeof item === "string") {
      writer.u8(4);
      writer.string(item);
    } else {
      writer.u8(Array.isArray(item) ? 5 : 6);
      writer.varint(keys!.length);

      if (!Array.isArray(item)) for (const key of keys!) writer.string(key);
    }
  });

  return writer.finish();
}

export interface ValueDecodeBudget {
  remaining: number;
}

export function decodeValue(
  bytes: Uint8Array,
  budget: ValueDecodeBudget = { remaining: MAX_BINARY_ITEMS },
): unknown {
  const reader = new BinaryReader(bytes);

  let items = 0;

  function read(depth: number): unknown {
    if (depth > MAX_BINARY_DEPTH) throw new Error("APSE value depth exceeded");

    bounded(++items, MAX_BINARY_ITEMS);
    bounded(--budget.remaining, MAX_BINARY_ITEMS);

    const tag = reader.u8();

    if (tag === 0) return null;
    if (tag === 1 || tag === 2) return tag === 2;
    if (tag === 3) return reader.f64();
    if (tag === 4) return reader.string();
    if (tag !== 5 && tag !== 6) throw new Error("Invalid APSE value tag");

    const count = reader.varint(Math.min(budget.remaining, reader.remaining));

    if (tag === 5) return Array.from({ length: count }, () => read(depth + 1));

    const keys: string[] = [];

    for (let i = 0; i < count; i++) {
      const key = reader.string();

      if (i && key <= keys[i - 1]!) throw new Error("Noncanonical APSE object keys");

      keys.push(key);
    }

    const result: Record<string, unknown> = {};

    for (const key of keys)
      Object.defineProperty(result, key, {
        value: read(depth + 1),
        writable: true,
        enumerable: true,
        configurable: true,
      });

    return result;
  }

  const value = read(0);

  reader.end();

  return value;
}

function jsonStringBytes(value: string): number {
  let size = bounded(2 + Buffer.byteLength(value));

  for (const match of value.matchAll(/["\\\u0000-\u001F]|[\uD800-\uDFFF]/gu)) {
    const code = match[0].charCodeAt(0);

    size = bounded(
      size +
        (code >= 0xd800
          ? 3
          : code === 34 || code === 92 || [8, 9, 10, 12, 13].includes(code)
            ? 1
            : 5),
    );
  }

  return size;
}

export function logicalValueBytes(value: unknown): number {
  let size = 0,
    items = 0;

  inspect(value, (item, keys) => {
    bounded(++items, MAX_BINARY_ITEMS);
    size = bounded(
      size +
        (item === null
          ? 4
          : typeof item === "boolean"
            ? item
              ? 4
              : 5
            : typeof item === "number"
              ? String(item).length
              : typeof item === "string"
                ? jsonStringBytes(item)
                : 2 +
                  Math.max(0, keys!.length - 1) +
                  (Array.isArray(item)
                    ? 0
                    : keys!.reduce((n, key) => bounded(n + jsonStringBytes(key) + 1), 0))),
    );
  });

  return size;
}
