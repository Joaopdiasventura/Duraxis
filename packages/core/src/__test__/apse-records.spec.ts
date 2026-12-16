import { describe, expect, it, vi } from "vitest";
import {
  encodeBinaryRecord,
  decodeBinaryRecord,
  binaryRecordProjection,
} from "../physical/strategies/adaptive/records.js";
import { compileLayout, LayoutSnapshot } from "../physical/strategies/adaptive/layout.js";
import { logicalValueBytes } from "../physical/strategies/adaptive/values.js";
import { createBinaryIndexes } from "../physical/strategies/adaptive/indexes.js";
import { digest } from "../physical/strategies/adaptive/binary.js";
import { BPlusTree } from "../indexes/bptree/bptree.js";
import { BPlusTreeValidator } from "../indexes/bptree/bptree-validator.js";
import type { BPlusTreeNode } from "../indexes/bptree/bptree-node.js";
import type { CollectionDefinition } from "../catalog/collection-schema-model.js";

const schema: CollectionDefinition = {
  name: "items",
  fields: {
    id: { type: "string", primary: true },
    n: { type: "number", nullable: true },
    b: { type: "boolean" },
    text: { type: "string", nullable: true },
    data: { type: "json" },
    date: { type: "date" },
  },
  indexes: [],
};

describe("APSE DBF records", () => {
  it("matches an independently assembled empty-record golden fixture", () => {
    const layout = compileLayout({ name: "x", fields: {}, indexes: [] });
    const record = encodeBinaryRecord(layout, {});
    const golden = Buffer.from(
      "44424631010000006e0000006c0000003818584cc3e12daf18d90d0886a51758ae14075744743aed005042df3490950601000000000000000000000000000000020000006c00000002000000ceb827ad3d3884fd4d50ae6099d6d50c09a21e72ebd309708e8b69d93df19e550600",
      "hex",
    );
    expect(Buffer.from(record.bytes)).toEqual(golden);
    expect(decodeBinaryRecord(golden, record.reference, new LayoutSnapshot([layout]))).toEqual({});
  });
  it("rejects structurally invalid records even with recomputed trusted hashes", () => {
    const layout = compileLayout(schema),
      snapshot = new LayoutSnapshot([layout]);
    const record = encodeBinaryRecord(layout, { id: "x", n: 7 });
    const corruptions = [
      (data: Uint8Array) => {
        data[68] = data[68]! | 3;
      },
      (data: Uint8Array) => {
        new DataView(data.buffer).setUint32(
          68 + Math.ceil(layout.fields.length / 4),
          data.length + 1,
          true,
        );
      },
      (data: Uint8Array) => {
        new DataView(data.buffer).setUint32(64, 2, true);
      },
    ];
    for (const corrupt of corruptions) {
      const bytes = record.bytes.slice();
      corrupt(bytes);
      const reference = {
        ...record.reference,
        metadataDigest: Buffer.from(
          digest(bytes.subarray(0, record.reference.metadataBytes)),
        ).toString("hex"),
        recordDigest: Buffer.from(digest(bytes)).toString("hex"),
      };
      expect(() => decodeBinaryRecord(bytes, reference, snapshot)).toThrow();
    }
  });
  it("round trips fixed, variable, missing, null and Unicode without JSON serialization", () => {
    const layout = compileLayout(schema),
      snapshot = new LayoutSnapshot([layout]);
    const values = [
      {
        id: "a",
        n: 1,
        b: false,
        text: "😀\ud800",
        data: { nested: [null, true, 1e-23] },
        date: "2026-12-16T00:00:00.000Z",
      },
      { id: "b", n: null, text: null },
      { id: "c" },
    ];
    const stringify = vi.spyOn(JSON, "stringify").mockImplementation(() => {
      throw Error("JSON staging");
    });
    try {
      for (const value of values) {
        const record = encodeBinaryRecord(layout, value);
        expect(decodeBinaryRecord(record.bytes, record.reference, snapshot)).toEqual(value);
        expect(encodeBinaryRecord(layout, value)).toEqual(record);
      }
    } finally {
      stringify.mockRestore();
    }
  });
  it("accounts for JSON logical bytes without creating JSON text", () => {
    for (const value of [
      null,
      -0,
      1e23,
      {},
      [],
      { a: '😀\ud800\udfff\u0001\t"\\', b: [1, true, false, null] },
    ])
      expect(logicalValueBytes(value)).toBe(Buffer.byteLength(JSON.stringify(value)));
    let seed = 91;
    for (let i = 0; i < 200; i++) {
      let value = "";
      for (let j = 0; j < 80; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        value += String.fromCharCode(seed & 65535);
      }
      expect(logicalValueBytes(value)).toBe(Buffer.byteLength(JSON.stringify(value)));
    }
  });
  it("authenticates selected ranges independently and enforces storage version consistency", () => {
    const layout = compileLayout(schema),
      snapshot = new LayoutSnapshot([layout]);
    const record = encodeBinaryRecord(layout, {
      id: "a",
      n: 7,
      text: null,
      data: "x".repeat(20000),
    });
    const plan = binaryRecordProjection(record.reference, snapshot);
    const metadata = plan.decodeMetadata({
      data: record.bytes.subarray(0, plan.range.length),
      offset: 0,
      objectSize: record.bytes.length,
      version: "v1",
      physicalBytesRead: plan.range.length,
    });
    let readBytes = plan.range.length;
    for (const name of ["id", "n", "text"]) {
      const range = metadata.fields.find((f) => f.field === name)!;
      const data = record.bytes.subarray(range.offset, range.offset + range.length);
      readBytes += data.length;
      expect(plan.decodeField(data, range)).toEqual(name === "id" ? "a" : name === "n" ? 7 : null);
      expect(() =>
        plan.validateFieldResponse(
          {
            data,
            offset: range.offset,
            objectSize: record.bytes.length,
            version: "v2",
            physicalBytesRead: data.length,
          },
          range,
          "v1",
        ),
      ).toThrow();
      if (data.length) {
        const corrupt = data.slice();
        corrupt[0] = corrupt[0]! ^ 1;
        expect(() => plan.decodeField(corrupt, range)).toThrow();
      }
    }
    expect(readBytes).toBeLessThan(record.bytes.length / 10);
    expect(metadata.fields.find((f) => f.field === "b")).toBeUndefined();
    const bad = record.bytes.slice();
    bad[16] = bad[16]! ^ 1;
    expect(() =>
      plan.decodeMetadata({
        data: bad.subarray(0, plan.range.length),
        offset: 0,
        objectSize: bad.length,
        version: "v1",
        physicalBytesRead: plan.range.length,
      }),
    ).toThrow();
    expect(() => decodeBinaryRecord(bad, record.reference, snapshot)).toThrow();
  });
  it("resolves historical layouts and preserves additional fields", () => {
    const first = compileLayout({ ...schema, allowAdditionalFields: true }),
      second = compileLayout(
        { ...schema, fields: { ...schema.fields, newField: { type: "boolean" } } },
        first,
      );
    const record = encodeBinaryRecord(first, { id: "x", extra: { nested: [2, 3] } });
    expect(
      decodeBinaryRecord(record.bytes, record.reference, new LayoutSnapshot([first, second])),
    ).toEqual({ id: "x", extra: { nested: [2, 3] } });
    expect(() =>
      decodeBinaryRecord(record.bytes, record.reference, new LayoutSnapshot([second])),
    ).toThrow();
    expect(() => binaryRecordProjection(record.reference, new LayoutSnapshot([first]))).toThrow(
      "complete record decoding",
    );
    expect(() => encodeBinaryRecord(second, { id: "x", extra: 1 })).toThrow();
    expect(() => encodeBinaryRecord(second, { id: "x", b: null })).toThrow();
    expect(() => encodeBinaryRecord(second, { id: "x", n: "1" })).toThrow();
  });
});

it("uses shared B+Tree algorithms with binary byte capacity, retaining historical roots", async () => {
  const indexes = createBinaryIndexes({ maxKeys: 4096, maxNodeBytes: 512 });
  const pages = new Map<string, Uint8Array>();
  const io = {
    async read(ref: string) {
      const bytes = pages.get(ref);
      if (!bytes) throw Error("missing page");
      return indexes.pages.decode(bytes);
    },
    async write(node: BPlusTreeNode) {
      const ref = `p${pages.size}`;
      pages.set(ref, indexes.pages.encode(node));
      return ref;
    },
  };
  const tree = new BPlusTree(io, undefined, indexes);
  let root: string | null = null;
  for (let i = 0; i < 160; i++)
    root = await tree.put(root, Uint8Array.of(i), new Uint8Array(25).fill(i));
  const historical = root;
  const validation = await new BPlusTreeValidator(io, undefined, undefined, indexes).validate(root);
  expect(validation.valid).toBe(true);
  expect(validation.height).toBeGreaterThan(1);
  for (let i = 0; i < 160; i += 2) root = await tree.delete(root, Uint8Array.of(i));
  expect(
    (await new BPlusTreeValidator(io, undefined, undefined, indexes).validate(root)).valid,
  ).toBe(true);
  for (let i = 0; i < 160; i++) {
    expect(await tree.get(root, Uint8Array.of(i))).toEqual(
      i % 2 ? new Uint8Array(25).fill(i) : null,
    );
    expect(await tree.get(historical, Uint8Array.of(i))).toEqual(new Uint8Array(25).fill(i));
  }
  const ascending: number[] = [],
    descending: number[] = [];
  for await (const entry of tree.scan(root)) ascending.push(entry.key[0]!);
  for await (const entry of tree.scan(root, { direction: "DESC" })) descending.push(entry.key[0]!);
  expect(descending).toEqual([...ascending].reverse());
  expect(() => indexes.resolvePagePolicy({ maxKeys: 32 })).toThrow();
});
