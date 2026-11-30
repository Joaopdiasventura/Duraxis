import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import {
  BPlusTree,
  DuraxisDatabase,
  QueryContext,
  PrimaryIndex,
  SecondaryIndexManager,
  IndexRequiredError,
  MultipleRecordsFoundError,
  DuplicateMutationTargetError,
  TransactionConcurrency,
  type QueryPredicate,
} from "../index.js";
const eq = (field: string, value: string | number): QueryPredicate => ({
  type: "comparison",
  field,
  operator: "eq",
  value,
});
async function fixture(count = 100) {
  const db = new DuraxisDatabase({ storage: new MemoryStorageDriver() });
  await db.defineCollection({
    name: "items",
    fields: {
      id: { type: "number", primary: true },
      email: { type: "string" },
      group: { type: "number" },
      value: { type: "number" },
      note: { type: "string" },
    },
    indexes: [
      { name: "email", field: "email", unique: true },
      { name: "group", field: "group", unique: false },
      {
        name: "compound",
        fields: [
          { field: "group", order: "ASC" },
          { field: "value", order: "DESC" },
        ],
        unique: false,
      },
    ],
  });
  await db.transaction(async (tx) => {
    for (let id = 0; id < count; id++)
      await tx.insertDocument("items", {
        id,
        email: `email${id}`,
        group: id % 5,
        value: id,
        note: "old",
      });
  });
  return db;
}
afterEach(() => vi.restoreAllMocks());
describe("index-first mutations", () => {
  it("uses actual bounded primary and secondary traversal without collection scans", async () => {
    const db = await fixture();
    const scan = vi.spyOn(QueryContext.prototype, "scanCollection").mockImplementation(() => {
      throw new Error("full scan");
    });
    const originalPrimary = PrimaryIndex.prototype.scanReferences;
    vi.spyOn(PrimaryIndex.prototype, "scanReferences").mockImplementation(function (
      this: PrimaryIndex,
      root,
      options,
    ) {
      expect(options?.gt ?? options?.gte).toBeDefined();
      expect(options?.lt ?? options?.lte).toBeDefined();
      return originalPrimary.call(this, root, options);
    });
    const originalSecondary = SecondaryIndexManager.prototype.scanIds;
    vi.spyOn(SecondaryIndexManager.prototype, "scanIds").mockImplementation(function (
      this: SecondaryIndexManager,
      manifest,
      collection,
      index,
      options,
    ) {
      expect(options?.eq !== undefined || !!options?.prefix?.length || !!options?.range).toBe(true);
      return originalSecondary.call(this, manifest, collection, index, options);
    });
    await db.transaction(async (tx) => {
      expect(
        await tx.updateMany(
          "items",
          {
            type: "and",
            predicates: [
              { type: "comparison", field: "$id", operator: "gte", value: 20 },
              { type: "comparison", field: "$id", operator: "lt", value: 25 },
            ],
          },
          { value: 0 },
        ),
      ).toMatchObject({ matchedCount: 5, modifiedCount: 5 });
      expect(
        await tx.updateMany(
          "items",
          { type: "in", field: "$id", values: [1, 1, 2] },
          { note: "new" },
        ),
      ).toMatchObject({ matchedCount: 2 });
      expect(
        await tx.updateMany(
          "items",
          { type: "in", field: "email", values: Array.from({ length: 80 }, (_, i) => `email${i}`) },
          { note: "many" },
        ),
      ).toMatchObject({ matchedCount: 80 });
      expect(await tx.deleteOne("items", eq("email", "email99"))).toMatchObject({
        deletedCount: 1,
      });
    });
    expect(scan).not.toHaveBeenCalled();
    await db.close();
  });
  it("rejects ambiguous, overlapping and unindexed selectors atomically", async () => {
    const db = await fixture(10);
    await expect(
      db.transaction((tx) => tx.updateOne("items", eq("group", 1), { note: "bad" })),
    ).rejects.toBeInstanceOf(MultipleRecordsFoundError);
    await expect(
      db.transaction((tx) => tx.deleteMany("items", eq("note", "old"))),
    ).rejects.toBeInstanceOf(IndexRequiredError);
    await expect(
      db.transaction((tx) =>
        tx.updateBatch("items", [
          { id: 1, changes: { note: "bad" } },
          { where: eq("email", "email1"), changes: { note: "bad2" } },
        ]),
      ),
    ).rejects.toBeInstanceOf(DuplicateMutationTargetError);
    expect((await db.getDocument("items", 1))?.note).toBe("old");
    await db.close();
  });
  it("aborts a caught intermediate statement failure", async () => {
    const db = await fixture(5);
    await expect(
      db.transaction(async (tx) => {
        await expect(
          tx.updateBatch("items", [
            { id: 1, changes: { note: "bad" } },
            { id: 2, changes: { value: "invalid" } },
          ]),
        ).rejects.toThrow();
      }),
    ).rejects.toThrow();
    expect((await db.getDocument("items", 1))?.note).toBe("old");
    await db.close();
  });
  it("preserves statement membership and read-your-writes, handles empty IN", async () => {
    const db = await fixture(20);
    await db.transaction(async (tx) => {
      await tx.updateDocument("items", 0, { group: 1 });
      expect(
        await tx.updateMany("items", eq("group", 1), { group: 2 }, { returning: "ids" }),
      ).toMatchObject({ matchedCount: 5, modifiedCount: 5, ids: [0, 1, 6, 11, 16] });
      expect(await tx.deleteMany("items", { type: "in", field: "note", values: [] })).toMatchObject(
        { deletedCount: 0 },
      );
    });
    await db.close();
  });
  it("supports the lazy pessimistic facade without queue reentrancy", async () => {
    const db = await fixture(10);
    await db.transaction(
      async (tx) => {
        expect(await tx.updateByIds("items", [1, 2, 2], { note: "locked" })).toMatchObject({
          modifiedCount: 2,
        });
        expect(await tx.deleteOne("items", eq("email", "email3"))).toMatchObject({
          deletedCount: 1,
        });
      },
      { concurrency: TransactionConcurrency.PESSIMISTIC_WRITE },
    );
    expect((await db.getDocument("items", 1))?.note).toBe("locked");
    await db.close();
  });
  it("closes a lazy iterator and aborts on input failure", async () => {
    const db = await fixture(5);
    let closed = false;
    async function* input() {
      try {
        yield { id: 1, changes: { note: "bad" } };
        throw new Error("input failed");
      } finally {
        closed = true;
      }
    }
    await expect(db.transaction((tx) => tx.updateBatch("items", input()))).rejects.toThrow(
      "input failed",
    );
    expect(closed).toBe(true);
    expect((await db.getDocument("items", 1))?.note).toBe("old");
    await db.close();
  });
});

it("bounds selective execution as the collection grows", async () => {
  const observed: number[] = [];
  for (const count of [100, 500]) {
    const db = await fixture(count);
    const before = db.getMetrics();
    await db.transaction((tx) =>
      tx.updateOne("items", eq("email", "email1"), { note: "selected" }),
    );
    const after = db.getMetrics();
    const examined = after.documentsExamined - before.documentsExamined;
    observed.push(examined);
    expect(examined).toBeLessThanOrEqual(4);
    expect(after.indexEntriesExamined - before.indexEntriesExamined).toBeLessThanOrEqual(2);
    expect(after.indexNodesVisited - before.indexNodesVisited).toBeLessThan(12);
    await db.close();
  }
  expect(observed[0]).toBe(observed[1]);
});

it("rejects schema-related mutation fallbacks and rolls back safety-limit failures", async () => {
  const db = await fixture(10);
  await expect(
    db.transaction(async (tx) => {
      await tx.updateByIds("items", [1, 2, 3], { note: "bad" }, { maxAffectedRows: 2 });
    }),
  ).rejects.toThrow("maxAffectedRows");
  expect((await db.getDocument("items", 1))?.note).toBe("old");
  await expect(
    db.transaction(async (tx) => {
      tx.addIndex("items", { name: "note", field: "note", unique: false });
      await tx.deleteMany("items", eq("note", "old"));
    }),
  ).rejects.toThrow("Commit schema changes");
  await db.transaction(async (tx) => {
    expect(
      await tx.updateByIds("items", [999, 1], { note: "new" }, { maxAffectedRows: 1 }),
    ).toMatchObject({ matchedCount: 1 });
  });
  await db.close();
});

it.each(["CASCADE", "SET_NULL"] as const)(
  "performs %s through the supporting index without primary traversal",
  async (action) => {
    const db = new DuraxisDatabase({ storage: new MemoryStorageDriver() });
    await db.defineCollections([
      { name: "parents", fields: { id: { type: "number", primary: true } }, indexes: [] },
      {
        name: "children",
        fields: {
          id: { type: "number", primary: true },
          parent: { type: "number", nullable: true },
        },
        indexes: [{ name: "parent", field: "parent", unique: false }],
        foreignKeys: [
          {
            name: "parent",
            field: "parent",
            references: { collection: "parents", field: "$id" },
            onDelete: action,
          },
        ],
      },
    ]);
    await db.transaction(async (tx) => {
      await tx.insertDocument("parents", { id: 1 });
      await tx.insertDocument("children", { id: 2, parent: 1 });
    });
    const scan = vi.spyOn(QueryContext.prototype, "scanCollection").mockImplementation(() => {
      throw new Error("full collection scan");
    });
    vi.spyOn(PrimaryIndex.prototype, "scanReferences").mockImplementation(() => {
      throw new Error("primary traversal");
    });
    expect(
      await db.transaction((tx) => tx.deleteByIds("parents", [1]), {
        concurrency: TransactionConcurrency.PESSIMISTIC_WRITE,
      }),
    ).toMatchObject({
      matchedCount: 1,
      deletedCount: 1,
    });
    expect(await db.getDocument("children", 2)).toEqual(
      action === "CASCADE" ? null : { parent: null },
    );
    expect(scan).not.toHaveBeenCalled();
    await db.close();
  },
);

it("handles indexed OR, residual NOT and descending composite ranges", async () => {
  const db = await fixture(100);
  const scan = vi.spyOn(QueryContext.prototype, "scanCollection").mockImplementation(() => {
    throw new Error("full scan");
  });
  await db.transaction(async (tx) => {
    expect(
      await tx.updateMany(
        "items",
        {
          type: "and",
          predicates: [
            eq("group", 1),
            { type: "comparison", field: "value", operator: "gte", value: 90 },
            { type: "not", predicate: eq("note", "excluded") },
          ],
        },
        { note: "range" },
      ),
    ).toMatchObject({ matchedCount: 2 });
    expect(
      await tx.deleteMany("items", {
        type: "or",
        predicates: [eq("email", "email1"), eq("$id", 2)],
      }),
    ).toMatchObject({ deletedCount: 2 });
    expect(
      await tx.updateMany(
        "items",
        {
          type: "and",
          predicates: [eq("group", 2), { type: "in", field: "value", values: [7, 12, 17] }],
        },
        { note: "composite" },
      ),
    ).toMatchObject({ modifiedCount: 3 });
    expect(
      await tx.deleteMany("items", {
        type: "and",
        predicates: [
          { type: "comparison", field: "$id", operator: "gt", value: 50 },
          { type: "comparison", field: "$id", operator: "lt", value: 10 },
        ],
      }),
    ).toMatchObject({ matchedCount: 0 });
  });
  expect(scan).not.toHaveBeenCalled();
  await db.close();
});

it("reports lock skips without hiding single-selector ambiguity", async () => {
  const db = await fixture(10);
  let release!: () => void;
  let ready!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const locked = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const owner = db.transaction(
    async (tx) => {
      await tx.getDocument("items", 1);
      ready();
      await gate;
    },
    { concurrency: TransactionConcurrency.PESSIMISTIC_WRITE },
  );
  await locked;
  try {
    expect(
      await db.transaction((tx) =>
        tx.updateByIds(
          "items",
          [1, 2, 999],
          { note: "skip" },
          { lock: { mode: "pessimistic_write", onLocked: "skip_locked" } },
        ),
      ),
    ).toMatchObject({ matchedCount: 2, modifiedCount: 1, skippedCount: 1 });
    await expect(
      db.transaction((tx) =>
        tx.deleteOne("items", eq("group", 1), {
          lock: { mode: "pessimistic_write", onLocked: "skip_locked" },
        }),
      ),
    ).rejects.toThrow("SKIP_LOCKED");
  } finally {
    release();
    await owner;
    await db.close();
  }
});

it("cancels streamed statements, closes iterators and preserves prior committed data", async () => {
  const db = await fixture(10);
  const controller = new AbortController();
  let closed = false;
  async function* updates() {
    try {
      yield { id: 1, changes: { note: "cancelled" } };
      controller.abort(new Error("cancel input"));
      yield { id: 2, changes: { note: "cancelled" } };
    } finally {
      closed = true;
    }
  }
  await expect(
    db.transaction((tx) => tx.updateBatch("items", updates(), { signal: controller.signal })),
  ).rejects.toThrow("cancel input");
  expect(closed).toBe(true);
  expect((await db.getDocument("items", 1))?.note).toBe("old");
  await db.close();
});

it("avoids document and secondary-index rewrites for unchanged effective values", async () => {
  const db = await fixture(10);
  const before = db.getMetrics().storage!.writes;
  expect(
    await db.transaction((tx) => tx.updateByIds("items", [1, 2], { note: "old" })),
  ).toMatchObject({ matchedCount: 2, modifiedCount: 0 });
  expect(db.getMetrics().storage!.writes).toBe(before);
  const batches = vi.spyOn(BPlusTree.prototype, "batch");
  await db.transaction((tx) => tx.updateByIds("items", [1, 2], { note: "changed" }));
  // Only the primary tree changes when all secondary keys remain equal.
  expect(batches).toHaveBeenCalledTimes(1);
  await db.close();
});

it("cancels a pending asynchronous next() and requests iterator closure", async () => {
  const db = await fixture(3);
  const controller = new AbortController();
  let started!: () => void;
  const pending = new Promise<void>((resolve) => {
    started = resolve;
  });
  let closed = false;
  const input: AsyncIterable<{ id: number; changes: { note: string } }> = {
    [Symbol.asyncIterator]() {
      return {
        next() {
          started();
          return new Promise(() => {});
        },
        async return() {
          closed = true;
          return { done: true, value: undefined };
        },
      };
    },
  };
  const mutation = db.transaction((tx) =>
    tx.updateBatch("items", input, { signal: controller.signal }),
  );
  const rejection = expect(mutation).rejects.toThrow("pending input cancelled");
  await pending;
  controller.abort(new Error("pending input cancelled"));
  await rejection;
  expect(closed).toBe(true);
  expect((await db.getDocument("items", 1))?.note).toBe("old");
  await db.close();
});
