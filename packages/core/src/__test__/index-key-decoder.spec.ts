import { describe, it, expect } from "vitest";
import {
  decodeSecondaryIndexKey,
  encodeSecondaryKey,
  type CollectionDefinition,
  type IndexScalar,
} from "../index.js";
const schema: CollectionDefinition = {
  name: "decoded",
  fields: {
    id: { type: "number", primary: true },
    nil: { type: "string", nullable: true },
    flag: { type: "boolean" },
    number: { type: "number" },
    date: { type: "date" },
    text: { type: "string" },
  },
  indexes: [],
};
describe("composite index decoding", () => {
  it("roundtrips all scalar tags, UTF-8 escapes and mixed ASC/DESC fields", () => {
    const fields = ["nil", "flag", "number", "date", "text"],
      values: IndexScalar[] = [
        null,
        false,
        -123.5,
        new Date("2026-12-02T01:02:03.000Z"),
        "zero\0accent\u00e9\ud83d\ude00",
      ];
    for (const reverse of [false, true])
      for (const unique of [false, true]) {
        const index = {
          name: "mixed",
          unique,
          fields: fields.map((field, i) => ({
            field,
            order: (!!(i % 2) === reverse ? "DESC" : "ASC") as "ASC" | "DESC",
          })),
        };
        const bytes = encodeSecondaryKey(
          values,
          unique ? undefined : 42,
          index.fields.map((part) => part.order),
        );
        expect(decodeSecondaryIndexKey(bytes, index, schema, 42)).toEqual(values);
        for (let size = 0; size < bytes.length; size++)
          expect(() => decodeSecondaryIndexKey(bytes.slice(0, size), index, schema, 42)).toThrow();
        expect(() =>
          decodeSecondaryIndexKey(new Uint8Array([...bytes, 0]), index, schema, 42),
        ).toThrow();
        if (!unique)
          expect(() => decodeSecondaryIndexKey(bytes, index, schema, 43)).toThrow("suffix");
      }
  });
  it("rejects type mismatches, forbidden nulls and noncanonical numeric keys", () => {
    const index = { name: "number", unique: true, field: "number" };
    expect(() => decodeSecondaryIndexKey(encodeSecondaryKey("wrong"), index, schema, 1)).toThrow(
      "schema",
    );
    expect(() => decodeSecondaryIndexKey(encodeSecondaryKey(null), index, schema, 1)).toThrow(
      "schema",
    );
    const nan = new Uint8Array([0x30, 0xff, 0xf8, 0, 0, 0, 0, 0, 0]);
    expect(() => decodeSecondaryIndexKey(nan, index, schema, 1)).toThrow();
    expect(() => encodeSecondaryKey("\ud800")).toThrow("UTF-8");
    const text = { name: "text", unique: true, field: "text" };
    expect(decodeSecondaryIndexKey(encodeSecondaryKey("\ufefftext"), text, schema, 1)).toEqual([
      "\ufefftext",
    ]);
  });
});
