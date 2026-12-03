import { describe, it, expect } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import {
  DuraxisDatabase,
  count,
  countDistinct,
  sum,
  avg,
  min,
  max,
  ReferenceQueryExecutor,
  RuleBasedPlanner,
  PlanCompiler,
  QueryExecutor,
  HashAggregate,
  StreamAggregate,
  ScalarAggregate,
  ResourceExhaustedError,
  type LogicalQuery,
  type RawRow,
} from "../index.js";

async function fixture() {
  const storage = new MemoryStorageDriver(),
    db = new DuraxisDatabase({ storage });
  await db.defineCollection({
    name: "items",
    fields: {
      id: { type: "number", primary: true },
      category: { type: "string", required: true },
      value: { type: "number", nullable: true, required: true },
      optional: { type: "number", nullable: true },
      data: { type: "json", nullable: true },
      at: { type: "date", required: true },
    },
    indexes: [
      {
        name: "category_value",
        unique: false,
        fields: [
          { field: "category", order: "DESC" },
          { field: "value", order: "ASC" },
        ],
      },
      { name: "optional", unique: false, field: "optional" },
    ],
  });
  await db.transaction(async (tx) => {
    for (const [id, category, value, optional] of [
      [1, "a", 2, 1],
      [2, "a", 4, null],
      [3, "b", 8, undefined],
      [4, "b", null, undefined],
    ] as const)
      await tx.insertDocument("items", {
        id,
        category,
        value,
        at: new Date(2026, 0, id),
        ...(optional !== undefined ? { optional } : {}),
      });
  });
  return { db, storage };
}
const query: LogicalQuery = {
  collection: "items",
  aggregation: {
    groupBy: ["category"],
    select: [
      { alias: "category", expression: { type: "field", field: "category" } },
      { alias: "n", expression: count() },
      { alias: "present", expression: count("value") },
      { alias: "distinct", expression: countDistinct("value") },
      { alias: "total", expression: sum("value") },
      { alias: "mean", expression: avg("value") },
      { alias: "low", expression: min("value") },
      { alias: "high", expression: max("value") },
    ],
  },
  orderBy: [{ field: "category", direction: "ASC" }],
};

describe("native aggregation", () => {
  it("falls back safely after transactional index changes and rejects unproven physical strategies", async () => {
    const { db } = await fixture();
    try {
      await db.transaction(async (tx) => {
        tx.addIndex("items", {
          name: "at_value",
          unique: false,
          fields: [
            { field: "at", order: "ASC" },
            { field: "value", order: "DESC" },
          ],
        });
        const changed: LogicalQuery = {
          collection: "items",
          where: {
            type: "in",
            field: "at",
            values: [new Date(2026, 0, 1), new Date(2026, 0, 1)],
          },
          aggregation: {
            groupBy: [],
            select: [
              { alias: "n", expression: count() },
              { alias: "total", expression: sum("value") },
            ],
          },
        };
        const rows: RawRow[] = [];
        for await (const row of tx.queryRaw(changed)) rows.push(row);
        expect(rows).toEqual([{ n: 1, total: 2 }]);
        await expect(
          (async () => {
            for await (const _row of tx.queryRaw({ ...changed, accessPolicy: "require-index" })) {
              /* consume */
            }
          })(),
        ).rejects.toThrow("captured");
      });
      expect(
        await db.queryRawAll({
          collection: "items",
          where: {
            type: "in",
            field: "at",
            values: [new Date(2026, 0, 1), new Date(2026, 0, 1)],
          },
          aggregation: { groupBy: [], select: [{ alias: "n", expression: count() }] },
        }),
      ).toEqual([{ n: 1 }]);
      expect(
        await db.queryRawAll({
          collection: "items",
          where: { type: "in", field: "$id", values: [1, 1, 2] },
          aggregation: { groupBy: [], select: [{ alias: "n", expression: count() }] },
        }),
      ).toEqual([{ n: 2 }]);
      const dates: LogicalQuery = {
        collection: "items",
        aggregation: {
          groupBy: ["at"],
          select: [
            { alias: "date", expression: { type: "field", field: "at" } },
            { alias: "n", expression: count() },
          ],
        },
        orderBy: [{ field: "date", direction: "ASC" }],
      };
      expect((await db.explain(dates)).plan.aggregation?.strategy).toBe("stream");
      expect(await db.queryRawAll(dates)).toEqual(
        [1, 2, 3, 4].map((day) => ({ date: new Date(2026, 0, day), n: 1 })),
      );
      await db.transaction(async (tx) => {
        const context = tx.createQueryContext();
        try {
          const plan = new RuleBasedPlanner().plan(query, context.catalog, context.limits);
          expect(() =>
            new PlanCompiler().compile(
              {
                ...plan,
                aggregation: {
                  ...plan.aggregation!,
                  strategy: "scalar",
                },
              },
              context.catalog,
            ),
          ).toThrow("strategy");
        } finally {
          context.close();
        }
      });
    } finally {
      await db.close();
    }
  });
  it("streams a single covered join key without materializing its entire fanout", async () => {
    const { db } = await fixture();
    try {
      await db.defineCollection({
        name: "owners",
        fields: { id: { type: "string", primary: true } },
        indexes: [],
      });
      await db.transaction(async (tx) => {
        await tx.insertDocument("owners", { id: "a" });
        for (let id = 10000; id < 12000; id++)
          await tx.insertDocument("items", {
            id,
            category: "a",
            value: 1,
            at: new Date(2026, 0, 1),
          });
      });
      const raw: LogicalQuery = {
        collection: "owners",
        alias: "owner",
        where: { type: "comparison", field: "$id", operator: "eq", value: "a" },
        joins: [
          {
            type: "inner",
            source: "owner",
            alias: "child",
            collection: "items",
            keys: [{ source: "$id", target: "category" }],
          },
        ],
        aggregation: {
          groupBy: [],
          select: [{ alias: "id", expression: { type: "field", field: "child.$id" } }],
        },
        limit: 1,
      };
      await db.transaction(async (tx) => {
        const context = tx.createQueryContext();
        try {
          const plan = new RuleBasedPlanner().plan(raw, context.catalog, context.limits);
          expect(plan.aggregation?.indexOnly).toBe(true);
          const rows = [];
          for await (const row of new QueryExecutor().raw(
            context,
            raw,
            new PlanCompiler().compile(plan, context.catalog),
            plan,
          ))
            rows.push(row);
          expect(rows).toHaveLength(1);
          expect(context.metrics.entriesExamined).toBeLessThan(10);
          expect(context.metrics.documentsFetched).toBe(0);
        } finally {
          context.close();
        }
      });
      expect(
        await db.queryRawAll({
          ...raw,
          limit: undefined,
          aggregation: {
            groupBy: [],
            select: [
              { alias: "n", expression: count() },
              { alias: "total", expression: sum("child.value") },
            ],
          },
        }),
      ).toEqual([{ n: 2002, total: 2006 }]);
    } finally {
      await db.close();
    }
  });
  it("projects JSON without hydration, counts nonnull JSON, and bounds raw ORDER BY", async () => {
    const { db } = await fixture();
    try {
      await db.transaction(async (tx) => {
        await tx.upsertDocument("items", {
          id: 1,
          category: "a",
          value: 2,
          at: new Date(2026, 0, 1),
          data: { flag: true },
        });
        await tx.upsertDocument("items", {
          id: 4,
          category: "b",
          value: null,
          at: new Date(2026, 0, 4),
          data: [4],
        });
      });
      expect(
        await db.queryRawAll({
          collection: "items",
          aggregation: { select: [{ alias: "n", expression: count("data") }], groupBy: [] },
        }),
      ).toEqual([{ n: 2 }]);
      expect(
        await db.queryRawAll({
          collection: "items",
          aggregation: {
            select: [
              { alias: "id", expression: { type: "field", field: "$id" } },
              { alias: "data", expression: { type: "field", field: "data" } },
            ],
            groupBy: [],
            having: { type: "isNull", field: "data" },
          },
        }),
      ).toEqual([
        { id: 2, data: null },
        { id: 3, data: null },
      ]);
      await expect(db.queryRawAll(query, { maxSortRowsInMemory: 1 })).rejects.toBeInstanceOf(
        ResourceExhaustedError,
      );
      expect(
        await db.queryRawAll(
          { ...query, orderBy: [{ field: "total", direction: "DESC" }], limit: 1 },
          { maxSortRowsInMemory: 1 },
        ),
      ).toEqual([
        { category: "b", n: 2, present: 1, distinct: 1, total: 8, mean: 8, low: 8, high: 8 },
      ]);
    } finally {
      await db.close();
    }
  });
  it("cancels an in-flight index-only read and releases the snapshot after storage settles", async () => {
    const { db, storage } = await fixture(),
      get = storage.get.bind(storage);
    let entered!: () => void,
      release!: () => void,
      block = true;
    const ready = new Promise<void>((resolve) => {
        entered = resolve;
      }),
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
    storage.get = async (key, options) => {
      const object = await get(key, options);
      if (block && key.includes("/indexes/nodes/")) {
        block = false;
        entered();
        await gate;
      }
      return object;
    };
    try {
      const controller = new AbortController(),
        reading = db.queryRawAll(query, { signal: controller.signal });
      const rejected = expect(reading).rejects.toThrow("cancel aggregate");
      await ready;
      controller.abort(new Error("cancel aggregate"));
      expect(db.getMetrics().resources.current.pendingOperations).toBeGreaterThan(0);
      release();
      await rejected;
      await db.close();
      expect(db.getMetrics().resources.current.workingBytes ?? 0).toBe(0);
    } finally {
      release?.();
      await db.close();
    }
  });
  it("matches the independent reference and every valid accumulator strategy on seeded data", async () => {
    const { db } = await fixture();
    let seed = 0x5eed;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
    try {
      await db.transaction(async (tx) => {
        for (let id = 10; id < 60; id++)
          await tx.insertDocument("items", {
            id,
            category: String(random() % 5),
            value: random() % 5 === 0 ? null : random() % 30,
            at: new Date(Date.UTC(2026, 0, id)),
            ...(id % 3 ? { optional: random() % 3 } : {}),
          });
      });
      for (let iteration = 0; iteration < 12; iteration++) {
        const scalar = iteration % 3 === 0,
          field = iteration % 3 === 1 ? "optional" : "category";
        const candidate: LogicalQuery = {
          ...query,
          where:
            iteration % 2
              ? {
                  type: "comparison",
                  field: "category",
                  operator: "gte",
                  value: String(random() % 4),
                }
              : { type: "comparison", field: "$id", operator: "gte", value: random() % 20 },
          orderBy: undefined,
          aggregation: {
            ...query.aggregation!,
            groupBy: scalar ? [] : [field],
            select: [
              ...(scalar ? [] : [{ alias: "key", expression: { type: "field" as const, field } }]),
              ...query.aggregation!.select.slice(1),
            ],
          },
        };
        const run = async (mode: "reference" | "native" | "hash" | "stream" | "scalar") =>
          db.transaction(async (tx) => {
            const context = tx.createQueryContext();
            try {
              const plan = new RuleBasedPlanner().plan(candidate, context.catalog, context.limits),
                rows: RawRow[] = [];
              if (mode === "stream" && plan.aggregation!.strategy !== "stream") return undefined;
              if (mode === "scalar" && !scalar) return undefined;
              const source = new PlanCompiler().compile(plan, context.catalog);
              const iterator =
                mode === "reference"
                  ? new ReferenceQueryExecutor().raw(context, candidate)
                  : new QueryExecutor().raw(
                      context,
                      candidate,
                      source,
                      plan,
                      mode === "native"
                        ? undefined
                        : (input, schema) =>
                            mode === "hash" && !scalar
                              ? new HashAggregate(input, candidate.aggregation!, schema)
                              : mode === "stream"
                                ? new StreamAggregate(
                                    input,
                                    candidate.aggregation!,
                                    schema,
                                    plan.aggregation!.groupOrder,
                                  )
                                : new ScalarAggregate(input, candidate.aggregation!, schema),
                    );
              for await (const row of iterator) rows.push(row);
              return rows.map((row) => JSON.stringify(row)).sort();
            } finally {
              context.close();
            }
          });
        const reference = await run("reference");
        for (const mode of ["native", "hash", "stream", "scalar"] as const) {
          const result = await run(mode);
          if (result) expect(result).toEqual(reference);
        }
      }
    } finally {
      await db.close();
    }
  });
  it("keeps a covered stream on its captured snapshot during concurrent commits", async () => {
    const { db } = await fixture();
    try {
      const iterator = db.queryRaw({ ...query, orderBy: undefined })[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.value?.category).toBe("b");
      await db.transaction((tx) =>
        tx.insertDocument("items", { id: 99, category: "a", value: 100, at: new Date(2026, 0, 1) }),
      );
      const second = await iterator.next();
      expect(second.value?.n).toBe(2);
      await iterator.return?.();
      expect(db.getMetrics().resources.current.workingBytes ?? 0).toBe(0);
    } finally {
      await db.close();
    }
  });
  it("bounds hash groups, distinct sets and raw sorting and rejects numeric overflow", async () => {
    const { db, storage } = await fixture();
    await db.close();
    const limited = new DuraxisDatabase({
      storage,
      resources: { maxAggregateGroups: 1, maxDistinctValues: 1 },
    });
    try {
      await expect(
        limited.queryRawAll({
          collection: "items",
          aggregation: { groupBy: ["optional"], select: [{ alias: "n", expression: count() }] },
        }),
      ).rejects.toBeInstanceOf(ResourceExhaustedError);
      await expect(
        limited.queryRawAll({
          collection: "items",
          aggregation: {
            groupBy: [],
            select: [{ alias: "n", expression: countDistinct("value") }],
          },
        }),
      ).rejects.toBeInstanceOf(ResourceExhaustedError);
      expect(limited.getMetrics().resources.current.workingBytes ?? 0).toBe(0);
      await limited.transaction(async (tx) => {
        await tx.upsertDocument("items", {
          id: 1,
          category: "a",
          value: 1e308,
          at: new Date(2026, 0, 1),
        });
        await tx.upsertDocument("items", {
          id: 2,
          category: "a",
          value: 1e308,
          at: new Date(2026, 0, 2),
        });
      });
      await expect(
        limited.queryRawAll({
          collection: "items",
          aggregation: { groupBy: [], select: [{ alias: "n", expression: sum("value") }] },
        }),
      ).rejects.toThrow("overflow");
    } finally {
      await limited.close();
    }
  });
  it("executes covered stream groups without persisted document reads", async () => {
    const { db, storage } = await fixture();
    const get = storage.get.bind(storage);
    let objects = 0;
    storage.get = async (key, options) => {
      if (key.includes("/objects/")) objects++;
      return get(key, options);
    };
    try {
      const explanation = await db.explain(query);
      expect(explanation.plan.aggregation).toMatchObject({ strategy: "stream", indexOnly: true });
      expect(await db.queryRawAll(query)).toEqual([
        { category: "a", n: 2, present: 2, distinct: 2, total: 6, mean: 3, low: 2, high: 4 },
        { category: "b", n: 2, present: 1, distinct: 1, total: 8, mean: 8, low: 8, high: 8 },
      ]);
      expect(objects).toBe(0);
    } finally {
      await db.close();
    }
  });
  it("handles scalar emptiness, nullable/missing groups, HAVING and ordering", async () => {
    const { db } = await fixture();
    try {
      const empty = {
        ...query,
        where: { type: "comparison" as const, field: "$id", operator: "lt" as const, value: 0 },
        orderBy: undefined,
        aggregation: {
          ...query.aggregation!,
          groupBy: [],
          select: query.aggregation!.select.slice(1),
        },
      };
      expect(await db.queryRawAll(empty)).toEqual([
        { n: 0, present: 0, distinct: 0, total: null, mean: null, low: null, high: null },
      ]);
      const optional = {
        collection: "items",
        aggregation: {
          groupBy: ["optional"],
          select: [
            { alias: "key", expression: { type: "field" as const, field: "optional" } },
            { alias: "n", expression: count() },
          ],
          having: { type: "comparison" as const, field: "n", operator: "gt" as const, value: 1 },
        },
        orderBy: [{ field: "n", direction: "DESC" as const }],
        limit: 1,
      };
      expect((await db.explain(optional)).plan.aggregation).toMatchObject({
        strategy: "hash",
        indexOnly: false,
      });
      expect(await db.queryRawAll(optional)).toEqual([{ key: null, n: 3 }]);
    } finally {
      await db.close();
    }
  });
  it("merges pending inserts, key changes and deletes into covered index order", async () => {
    const { db } = await fixture();
    try {
      await db.transaction(async (tx) => {
        await tx.upsertDocument("items", {
          id: 1,
          category: "b",
          value: 10,
          at: new Date(2026, 0, 1),
        });
        await tx.deleteDocument("items", 2);
        await tx.insertDocument("items", {
          id: 5,
          category: "c",
          value: 5,
          at: new Date(2026, 0, 5),
        });
        const rows: RawRow[] = [];
        for await (const row of tx.queryRaw(query)) rows.push(row);
        expect(rows.map((row) => [row.category, row.n, row.total])).toEqual([
          ["b", 3, 18],
          ["c", 1, 5],
        ]);
      });
    } finally {
      await db.close();
    }
  });
  it("rejects invalid expressions, aliases, locks, cursors and hydration", async () => {
    const { db } = await fixture();
    try {
      await expect(
        db.queryRawAll({
          ...query,
          aggregation: { groupBy: [], select: [{ alias: "n", expression: sum("category") }] },
        }),
      ).rejects.toThrow("numeric");
      await expect(
        db.queryRawAll({
          ...query,
          aggregation: { groupBy: [], select: [{ alias: "constructor", expression: count() }] },
        }),
      ).rejects.toThrow("alias");
      expect(() => db.queryRaw({ ...query, lock: { mode: "pessimistic_write" } })).toThrow();
      expect(() => db.queryRaw({ ...query, cursor: "bad" })).toThrow();
      await expect(db.queryAll(query)).rejects.toThrow("raw execution");
    } finally {
      await db.close();
    }
  });
});
