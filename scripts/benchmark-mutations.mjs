import { randomUUID } from "node:crypto";
import { DuraxisDatabase, TransactionConcurrency } from "../packages/core/dist/index.js";
import { DuraxisORM, Entity, PrimaryColumn, Column, Index } from "../packages/orm/dist/index.js";
import { MemoryStorageDriver } from "../packages/storage-memory/dist/index.js";

const args = new Map(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")));
const count = Number(args.get("records") ?? 10_000);
const iterations = Number(args.get("iterations") ?? 10);
const batchSize = Math.min(count, Number(args.get("batch-size") ?? 100));
const driverName = args.get("driver") ?? "memory";
if (![count, iterations, batchSize].every((n) => Number.isSafeInteger(n) && n > 0))
  throw new Error("Invalid benchmark parameters");
let storage;
if (driverName === "memory") storage = new MemoryStorageDriver();
else if (driverName === "disk") {
  const { AsyncDiskStorageDriver } = await import("../packages/storage-disk/dist/index.js");
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  storage = await AsyncDiskStorageDriver.open({
    directory: await mkdtemp(join(tmpdir(), "duraxis-mutation-bench-")),
  });
} else if (driverName === "s3") {
  if (process.env.DURAXIS_S3_INTEGRATION !== "1" || !process.env.DURAXIS_S3_TEST_BUCKET)
    throw new Error("Real S3 requires DURAXIS_S3_INTEGRATION=1 and DURAXIS_S3_TEST_BUCKET");
  const { S3StorageDriver } = await import("../packages/storage-s3/dist/index.js");
  storage = new S3StorageDriver({
    bucket: process.env.DURAXIS_S3_TEST_BUCKET,
    prefix: `duraxis-mutation-bench/${randomUUID()}`,
    client: { region: process.env.DURAXIS_S3_TEST_REGION ?? "us-east-1" },
  });
} else throw new Error("Use --driver=memory|disk|s3");
class Row {}
Entity("mutation_bench")(Row);
PrimaryColumn({ type: "number" })(Row.prototype, "id");
Column({ type: "string", unique: true })(Row.prototype, "email");
Column({ type: "number" })(Row.prototype, "tenant");
Column({ type: "number" })(Row.prototype, "rank");
Column({ type: "number" })(Row.prototype, "value");
Index("tenant_rank", [
  { property: "tenant", order: "ASC" },
  { property: "rank", order: "DESC" },
])(Row);
const database = new DuraxisDatabase({ storage });
const orm = new DuraxisORM({ database, entities: [Row], schema: { mode: "create" } });
await orm.initialize();
const repository = orm.getRepository(Row);
const document = (id) => ({
  id,
  email: `email${id}`,
  tenant: Math.floor(id / 100),
  rank: id % 100,
  value: 0,
});
for (let start = 0; start < count; start += 1000)
  await orm.transaction(async (manager) => {
    const repo = manager.getRepository(Row);
    for (let id = start; id < Math.min(count, start + 1000); id++) await repo.insert(document(id));
  });
const ids = Array.from({ length: batchSize }, (_, id) => id);
const deleteIds = Array.from({ length: Math.min(1000, count) }, (_, id) => id);
const diff = (after, before) =>
  Object.fromEntries(
    Object.entries(after)
      .filter(([, value]) => typeof value === "number")
      .map(([key, value]) => [key, value - (before[key] ?? 0)]),
  );
async function measure(name, workload, restore = async () => {}) {
  const samples = [];
  const metrics = database.getMetrics();
  let peakHeap = 0,
    peakRss = 0;
  const sampleMemory = () => {
    const m = process.memoryUsage();
    peakHeap = Math.max(peakHeap, m.heapUsed);
    peakRss = Math.max(peakRss, m.rss);
  };
  const timer = setInterval(sampleMemory, 5);
  const totals = {};
  let storageTotals = {};
  try {
    for (let iteration = 0; iteration < iterations; iteration++) {
      await restore();
      const before = database.getMetrics(),
        beforeStorage = storage.getMetrics?.() ?? {};
      const started = performance.now();
      await workload(iteration + 1);
      samples.push(performance.now() - started);
      sampleMemory();
      for (const [key, value] of Object.entries(diff(database.getMetrics(), before)))
        totals[key] = (totals[key] ?? 0) + value;
      for (const [key, value] of Object.entries(diff(storage.getMetrics?.() ?? {}, beforeStorage)))
        storageTotals[key] = (storageTotals[key] ?? 0) + value;
    }
  } finally {
    clearInterval(timer);
  }
  samples.sort((a, b) => a - b);
  const percentile = (p) =>
    samples[Math.min(samples.length - 1, Math.ceil(samples.length * p) - 1)];
  console.log(
    JSON.stringify({
      name,
      driver: driverName,
      records: count,
      iterations,
      batchSize,
      operationsPerSecond: (iterations * 1000) / samples.reduce((a, b) => a + b),
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      peakHeap,
      peakRss,
      database: totals,
      storage: storageTotals,
      concurrency: diff(database.getMetrics().concurrency, metrics.concurrency),
    }),
  );
}
const restoreIds = (selected) =>
  orm.transaction(async (manager) => {
    const repo = manager.getRepository(Row);
    for (const id of selected) await repo.upsert(document(id));
  });
try {
  await measure("primary update", (i) => repository.update(0, { value: i }));
  await measure(
    "unique delete",
    () => repository.deleteOne({ email: "email0" }),
    () => restoreIds([0]),
  );
  await restoreIds([0]);
  await measure("primary bulk update", (i) => repository.updateByIds(ids, { value: i }));
  await measure(
    "primary bulk delete",
    () => repository.deleteByIds(deleteIds),
    () => restoreIds(deleteIds),
  );
  await restoreIds(deleteIds);
  await measure("secondary bulk update", (i) => repository.updateMany({ tenant: 0 }, { value: i }));
  const compositeIds = Array.from({ length: Math.min(50, count) }, (_, id) => id);
  await measure(
    "composite bulk delete",
    () => repository.deleteMany({ tenant: 0, rank: { lt: 50 } }),
    () => restoreIds(compositeIds),
  );
  await restoreIds(ids);
  await measure("heterogeneous update", (i) =>
    repository.updateBatch(ids.map((id) => ({ id, changes: { value: i + id } }))),
  );
  await measure("async chunked update", (i) =>
    repository.updateBatch(
      (async function* () {
        for (const id of ids) yield { id, changes: { value: i } };
      })(),
      { mode: "chunked", batchSize: 32 },
    ),
  );
  for (const concurrency of [
    TransactionConcurrency.OPTIMISTIC,
    TransactionConcurrency.PESSIMISTIC_WRITE,
  ]) {
    await measure(`concurrent ${concurrency}`, async (i) => {
      const outcomes = await Promise.allSettled(
        [0, 1].map((id) =>
          orm.transaction((manager) => manager.getRepository(Row).updateByIds([id], { value: i }), {
            concurrency,
          }),
        ),
      );
      for (const outcome of outcomes)
        if (outcome.status === "rejected" && outcome.reason?.name !== "TransactionConflictError")
          throw outcome.reason;
    });
  }
  await measure("individual separate transactions", async (i) => {
    for (const id of ids) await repository.update(id, { value: i });
  });
  await measure("individual shared transaction", (i) =>
    orm.transaction(async (manager) => {
      const repo = manager.getRepository(Row);
      for (const id of ids) await repo.update(id, { value: i });
    }),
  );
} finally {
  await orm.close();
  await database.close({ closeStorage: true });
}
