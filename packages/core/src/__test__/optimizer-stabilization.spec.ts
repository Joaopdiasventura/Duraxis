import { expect, it } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import {
  DuraxisDatabase,
  ResourceScope,
  type CollectionStatistics,
  type QueryMetrics,
} from "../index.js";
import { QueryPlanningService } from "../query/planner/query-planning-service.js";
import { decodeStatistics, encodeStatistics } from "../query/statistics/statistics-persistence.js";
import { collectionSchemaSignature, recordKey } from "../catalog/collection-schema.js";
import { StorageKeyManager } from "../security/storage-key-manager.js";

const schema = {
  name: "items",
  fields: {
    id: { type: "number", primary: true },
    name: { type: "string" },
    body: { type: "string" },
  },
  indexes: [{ name: "name", field: "name", unique: false }],
} as const;
const catalog = new Map([["items", schema]]);
const base: CollectionStatistics = {
  collection: "items",
  schemaSignature: collectionSchemaSignature(schema)!,
  generation: "base",
  recordCount: 10,
  recordCountExact: true,
  confidence: 0.6,
  analyzedAt: Date.now(),
  sampleSize: 10,
  averageRecordBytes: 100,
  totalRecordBytes: 1000,
  fields: [],
  indexes: [],
};

// Capture exactly what the public planner passes to the executor, without storage reads.
function capture(
  service: QueryPlanningService,
  generation = "base",
  definition: Parameters<typeof collectionSchemaSignature>[0] = schema,
) {
  let result: CollectionStatistics | undefined;
  service.prepareMaterialization({ collection: "items", projection: ["name"] }, {
    catalog: new Map([["items", definition]]),
    snapshot: { manifest: { transactionId: generation } },
    prepareMaterialization: (
      _query: unknown,
      _materializer: unknown,
      stats?: CollectionStatistics,
    ) => {
      result = stats;
    },
  } as unknown as Parameters<QueryPlanningService["prepareMaterialization"]>[1]);
  return result;
}

it.each([true, false])(
  "preserves base exactness %s and known accumulated drift across persistence",
  (exact) => {
    const scope = new ResourceScope({ workingBytes: 1000000 });
    const service = new QueryPlanningService(
      { strategy: "cost-based", statistics: { mutationFraction: 1 } },
      scope,
    );
    const reopened = new QueryPlanningService(
      { strategy: "cost-based", statistics: { mutationFraction: 1 } },
      scope,
    );
    try {
      service.setStatistics({ ...base, recordCountExact: exact });
      const mutate = (
        target: QueryPlanningService,
        from: string,
        to: string,
        type: "put" | "delete",
      ) =>
        target.observeCommit(
          from,
          to,
          new Map([
            [
              recordKey("items", 1),
              type === "delete" ? { type } : { type, data: new Uint8Array() },
            ],
          ]),
          catalog,
        );
      mutate(service, "base", "one", "put");
      mutate(service, "one", "two", "put");
      mutate(service, "two", "three", "delete");
      const before = capture(service, "three")!;
      expect(before.mutationCount).toBe(3);
      expect(before.recordCountLowerBound).toBe(exact ? 9 : undefined);
      expect(before.recordCountUpperBound).toBe(exact ? 12 : undefined);
      expect(before.recordCountExact).toBe(false);
      expect(reopened.restore(service.serialize(), catalog, "three")).toBe(1);
      const restored = capture(reopened, "three")!;
      expect(restored.confidence).toBe(before.confidence);
      expect(restored.analyzedGeneration).toBe("base");
      expect(restored.mutationCount).toBe(3);
      expect(restored.revision).toBe(3);
      expect(restored.recordCountLowerBound).toBe(before.recordCountLowerBound);
      mutate(reopened, "three", "four", "put");
      expect(capture(reopened, "four")!.mutationCount).toBe(4);
      expect(reopened.needsRefresh("items")).toBe(true); // effective confidence < .4
      expect(capture(reopened, "base")!.recordCountUpperBound).toBeUndefined();
    } finally {
      service.close();
      reopened.close();
      scope.close();
    }
  },
);

it("clears stale sampled bounds, preserves unrelated commits and marks unknown gaps uncertain", () => {
  const scope = new ResourceScope({ workingBytes: 1000000 });
  const service = new QueryPlanningService({ strategy: "cost-based" }, scope);
  try {
    service.setStatistics({
      ...base,
      recordCountExact: false,
      recordCountLowerBound: 10,
      recordCountUpperBound: 10,
    });
    expect(capture(service)!.recordCountLowerBound).toBeUndefined();
    service.observeCommit("base", "unrelated", new Map(), catalog, []);
    expect(capture(service, "unrelated")!.confidence).toBe(base.confidence);
    service.setStatistics(base);
    service.observeCommit("external", "local", new Map(), catalog);
    expect(capture(service, "local")!.recordCountLowerBound).toBeUndefined();
    expect(capture(service, "local")!.recordCountExact).toBe(false);
    expect(service.needsRefresh("items")).toBe(true);
    expect(
      capture(service, "local", { ...schema, indexes: [] })?.recordCountUpperBound,
    ).toBeUndefined();
  } finally {
    service.close();
    scope.close();
  }
});

it("restores legacy advisory artifacts conservatively without inventing lifecycle evidence", () => {
  const scope = new ResourceScope({ workingBytes: 1000000 });
  const service = new QueryPlanningService({ strategy: "cost-based" }, scope);
  try {
    const bytes = encodeStatistics([
      { ...base, mutationCount: 3, revision: 4, analyzedGeneration: "original" },
    ]);
    expect(decodeStatistics(bytes, catalog)).toHaveLength(1);
    expect(service.restore(bytes, catalog, "base")).toBe(1);
    const stats = capture(service)!;
    expect(stats.mutationCount).toBe(3);
    expect(stats.revision).toBe(4);
    expect(stats.recordCountExact).toBe(false);
    expect(stats.recordCountLowerBound).toBeUndefined();
    expect(service.needsRefresh("items")).toBe(true);
    const again = new QueryPlanningService({ strategy: "cost-based" }, scope);
    try {
      expect(again.restore(service.serialize(), catalog, "base")).toBe(1);
      expect(capture(again)!.mutationCount).toBe(3);
      expect(capture(again)!.recordCountLowerBound).toBeUndefined();
    } finally {
      again.close();
    }
    bytes[bytes.length - 5] ^= 1;
    expect(decodeStatistics(bytes, catalog)).toEqual([]);
  } finally {
    service.close();
    scope.close();
  }
});

it.each(["json", "segmented"] as const)(
  "restores %s analysis through database close/reopen and accumulates subsequent drift",
  async (recordFormat) => {
    const storage = new MemoryStorageDriver();
    const options = {
      storage,
      recordFormat,
      optimizer: { strategy: "cost-based" as const, statistics: { autoAnalyze: false } },
    };
    let db = new DuraxisDatabase(options);
    const query = { collection: "items", projection: ["body"] };
    try {
      await db.defineCollection(schema);
      await db.transaction(async (tx) => {
        for (let id = 0; id < 10; id++)
          await tx.insertDocument("items", { id, name: "same", body: "body" });
      });
      await db.analyze("items");
      // A second collection's ANALYZE triggers existing amortized persistence after relevant mutations.
      await db.transaction((tx) => tx.updateDocument("items", 1, { name: "changed" }));
      await db.defineCollection({
        name: "other",
        fields: { id: { type: "number", primary: true } },
        indexes: [],
      });
      await db.analyze("other");
      const saved = JSON.parse(
        Buffer.from((await storage.get(new StorageKeyManager().statisticsKey))!.data).toString(),
      );
      const entry = saved.entries.find((s: CollectionStatistics) => s.collection === "items");
      expect(entry.lifecycle.mutations).toBe(1);
      await db.close();
      db = new DuraxisDatabase({
        ...options,
        recordFormat: recordFormat === "json" ? "segmented" : "json",
      });
      const confidence = (await db.explain(query)).optimizer!.statisticsConfidence!;
      expect(confidence).toBeCloseTo(1 / 1.2);
      await db.transaction((tx) => tx.deleteDocument("items", 2));
      expect((await db.explain(query)).optimizer!.statisticsConfidence).toBeCloseTo(1 / 1.4);
      expect(await db.queryAll(query)).toHaveLength(9);
    } finally {
      await db.close();
    }
  },
);

it.each(["json", "segmented", "mixed"] as const)(
  "ranks unknown %s encoding conservatively while execution adapts per record",
  async (encoding) => {
    const storage = new MemoryStorageDriver();
    const optimizer = {
      strategy: "cost-based" as const,
      statistics: { autoAnalyze: false, persist: false },
    };
    let db = new DuraxisDatabase({
      storage,
      optimizer,
      recordFormat: encoding === "segmented" ? "segmented" : "json",
    });
    try {
      await db.defineCollection(schema);
      await db.transaction((tx) =>
        tx.insertDocument("items", { id: 1, name: "same", body: "x".repeat(120000) }),
      );
      if (encoding === "mixed") {
        await db.close();
        db = new DuraxisDatabase({ storage, optimizer, recordFormat: "segmented" });
      }
      await db.transaction((tx) =>
        tx.insertDocument("items", { id: 2, name: "same", body: "x".repeat(120000) }),
      );
      await db.analyze("items");
      const query = {
        collection: "items",
        projection: ["name"],
        orderBy: [{ field: "$id", direction: "ASC" as const }],
      };
      const estimate = (await db.explain(query)).optimizer!.materializationEstimate!;
      expect(estimate.strategy).toBe("adaptive");
      expect(estimate.requestsPerDocument).toBe(1);
      expect(estimate.alternatives.map((a) => a.strategy)).toEqual(["full-document"]);
      let metrics: Readonly<QueryMetrics> | undefined;
      expect(
        await db.queryAll(query, {
          onMetrics: (m) => {
            metrics = m;
          },
        }),
      ).toHaveLength(2);
      expect(metrics!.materializationFallbacks).toBe(0);
      expect(metrics!.fullDocumentReads).toBe(
        encoding === "json" ? 2 : encoding === "mixed" ? 1 : 0,
      );
      expect(metrics!.projectedDocumentReads).toBe(
        encoding === "json" ? 0 : encoding === "mixed" ? 1 : 2,
      );
    } finally {
      await db.close();
    }
  },
);

it.each(["complete", "json", "no-ranges", "policy", "small", "cached"] as const)(
  "does not label normal %s reads as fallbacks",
  async (mode) => {
    const storage = new MemoryStorageDriver();
    const driver =
      mode === "no-ranges"
        ? {
            capabilities: { boundedReads: true },
            get: storage.get.bind(storage),
            put: storage.put.bind(storage),
            delete: storage.delete.bind(storage),
            list: storage.list.bind(storage),
          }
        : storage;
    const db = new DuraxisDatabase({
      storage: driver,
      recordFormat: mode === "json" ? "json" : "segmented",
      optimizer: {
        strategy: "cost-based",
        storageProfile: "s3",
        statistics: { autoAnalyze: false, persist: false },
        materialization: { strategy: mode === "policy" ? "full-document" : "adaptive" },
      },
    });
    try {
      await db.defineCollection(schema);
      await db.transaction((tx) =>
        tx.insertDocument("items", {
          id: 1,
          name: "selected",
          body: "x".repeat(mode === "small" ? 10 : 120000),
        }),
      );
      await db.transaction(async (tx) => {
        if (mode === "cached") await tx.getDocument("items", 1);
        let metrics: Readonly<QueryMetrics> | undefined;
        for await (const _ of tx.query(
          { collection: "items", projection: mode === "complete" ? undefined : ["name"] },
          {
            onMetrics: (m) => {
              metrics = m;
            },
          },
        )) {
          /* drain */
        }
        expect(metrics!.fullDocumentReads).toBe(1);
        expect(metrics!.projectedDocumentReads).toBe(0);
        expect(metrics!.materializationFallbacks).toBe(0);
        expect(metrics!.rangeRequests).toBe(0);
      });
    } finally {
      await db.close();
    }
  },
);

it.each(["fragmented", "contiguous", "coalesced", "economic"] as const)(
  "accounts for cold/warm %s discovery and actual physical ranges",
  async (placement) => {
    const storage = new MemoryStorageDriver();
    // Zero request prices prevent economically justified merging of the large fragmented gap.
    const { STORAGE_COST_PROFILES } = await import("../query/planner/optimizer-options.js");
    const db = new DuraxisDatabase({
      storage,
      recordFormat: "segmented",
      optimizer: {
        strategy: "cost-based",
        objective: "monetary-cost",
        statistics: { autoAnalyze: false, persist: false },
        materialization: { maxRanges: 1 },
        storageProfile: {
          ...STORAGE_COST_PROFILES.memory,
          requestPriceUsd: placement === "coalesced" ? 0.000001 : 0,
          transferPricePerGbUsd: 1,
          monetaryUnitUsd: 0.000001,
        },
      },
    });
    try {
      await db.defineCollection({
        name: "ranges",
        fields: {
          id: { type: "number", primary: true },
          a: { type: "string" },
          b: { type: "string" },
          c: { type: "string" },
          z: { type: "string" },
        },
        indexes: [],
      });
      await db.transaction((tx) =>
        tx.insertDocument("ranges", {
          id: 1,
          a: "a",
          b: placement === "fragmented" ? "x".repeat(120000) : "gap",
          c: "c",
          z: "x".repeat(120000),
        }),
      );
      const query = {
        collection: "ranges",
        projection:
          placement === "economic" ? ["z"] : placement === "contiguous" ? ["a", "b"] : ["a", "c"],
      };
      const runs: Readonly<QueryMetrics>[] = [];
      for (let i = 0; i < 2; i++)
        await db.queryAll(query, {
          onMetrics: (m) => {
            runs.push(m);
          },
        });
      const fallback = placement === "fragmented" || placement === "economic";
      expect(runs[0]!.directoryReads).toBe(1);
      expect(runs[1]!.directoryCacheHits).toBe(1);
      expect(runs[1]!.directoryReads).toBe(0);
      for (const metrics of runs) {
        expect(metrics.materializationFallbacks).toBe(fallback ? 1 : 0);
        expect(metrics.fullDocumentReads).toBe(fallback ? 1 : 0);
        expect(metrics.projectedDocumentReads).toBe(fallback ? 0 : 1);
      }
      expect(runs[0]!.rangeRequests).toBe(fallback ? 1 : 2);
      expect(runs[1]!.rangeRequests).toBe(fallback ? 0 : 1);
      expect(runs[0]!.projectedPhysicalBytesRead).toBeGreaterThan(
        runs[1]!.projectedPhysicalBytesRead,
      );
      expect(runs[0]!.physicalStorageRequests).toBe(runs[1]!.physicalStorageRequests + 1);
      if (placement === "coalesced") expect(runs[0]!.coalescedBytes).toBeGreaterThan(0);
    } finally {
      await db.close();
    }
  },
);

it("rejects segmented documents under JSON references without restricting raw binary objects", async () => {
  const { PrimaryIndex } = await import("../indexes/primary/primary-index.js");
  const { encodeSegmentedRecord } = await import("../catalog/segmented-record.js");
  const storage = new MemoryStorageDriver();
  const keys = new StorageKeyManager();
  const bytes = encodeSegmentedRecord(Buffer.from('{"name":"value"}'));
  const ref = keys.objectKey(bytes);
  await storage.put(ref, bytes, { condition: { type: "if-absent" } });
  const primary = new PrimaryIndex(storage, keys);
  expect(await primary.readObject(ref)).toEqual(bytes);
  await expect(primary.readObject(ref, { document: true })).rejects.toThrow("encoding");
  const binary = new Uint8Array([0, 255, 8]);
  const binaryRef = keys.objectKey(binary);
  await storage.put(binaryRef, binary, { condition: { type: "if-absent" } });
  expect(await primary.readObject(binaryRef)).toEqual(binary);
});

it("keeps empty exact and sampled analyses distinct", async () => {
  const db = new DuraxisDatabase({
    storage: new MemoryStorageDriver(),
    optimizer: { strategy: "cost-based", statistics: { autoAnalyze: false, persist: false } },
  });
  try {
    await db.defineCollection(schema);
    const exact = await db.analyze("items");
    const sampled = await db.analyze("items", { mode: "sample", maxRecords: 4 });
    const scope = new ResourceScope({ workingBytes: 1000000 });
    const service = new QueryPlanningService({ strategy: "cost-based" }, scope);
    try {
      service.setStatistics(exact);
      expect(capture(service, exact.generation)!.recordCountLowerBound).toBe(0);
      expect(capture(service, exact.generation)!.recordCountUpperBound).toBe(0);
      service.setStatistics(sampled);
      expect(capture(service, sampled.generation)!.recordCountLowerBound).toBeUndefined();
      expect(capture(service, sampled.generation)!.recordCountUpperBound).toBeUndefined();
    } finally {
      service.close();
      scope.close();
    }
    expect(await db.queryAll({ collection: "items" })).toEqual([]);
  } finally {
    await db.close();
  }
});

it("retains unknown gaps through serialization and applies age penalties once after reopen", () => {
  const scope = new ResourceScope({ workingBytes: 1000000 });
  const options = { strategy: "cost-based" as const, statistics: { maxAgeMs: 10000 } };
  const service = new QueryPlanningService(options, scope);
  const reopened = new QueryPlanningService(options, scope);
  try {
    service.setStatistics({ ...base, analyzedAt: Date.now() - 15000 });
    service.observeCommit("unobserved", "current", new Map(), catalog);
    const before = capture(service, "current")!;
    reopened.restore(service.serialize(), catalog, "current");
    const after = capture(reopened, "current")!;
    expect(after.confidence).toBe(before.confidence);
    expect(after.recordCountExact).toBe(false);
    expect(after.recordCountLowerBound).toBeUndefined();
    expect(reopened.needsRefresh("items")).toBe(true);
    service.setStatistics({ ...base, mutationCount: 2 });
    expect(capture(service)!.recordCountLowerBound).toBeUndefined();
  } finally {
    service.close();
    reopened.close();
    scope.close();
  }
});

it.each([true, false])(
  "restores reliable pristine legacy exactness %s without losing base confidence",
  (exact) => {
    const scope = new ResourceScope({ workingBytes: 1000000 });
    const service = new QueryPlanningService({ strategy: "cost-based" }, scope);
    try {
      const bytes = encodeStatistics([
        {
          ...base,
          recordCountExact: exact,
          mutationCount: 0,
          revision: 0,
          analyzedGeneration: "base",
        },
      ]);
      expect(service.restore(bytes, catalog, "base")).toBe(1);
      const restored = capture(service)!;
      expect(restored.confidence).toBe(base.confidence);
      expect(restored.recordCountExact).toBe(exact);
      expect(restored.recordCountLowerBound).toBe(exact ? 10 : undefined);
      expect(service.needsRefresh("items")).toBe(false);
    } finally {
      service.close();
      scope.close();
    }
  },
);
