import { performance } from "node:perf_hooks";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  DuraxisDatabase,
  CollectionScan,
  Filter,
  PlanCompiler,
  RuleBasedPlanner,
  QueryExecutor,
  ScalarAggregate,
  HashAggregate,
  StreamAggregate,
  count,
  sum,
} from "../packages/core/dist/index.js";
import { MemoryStorageDriver } from "../packages/storage-memory/dist/index.js";

const list = (name, fallback) => (process.env[name] ?? fallback).split(",").map(Number);
const sizes = list("BENCH_SIZES", "1000,100000,1000000"),
  cards = list("BENCH_CARDINALITIES", "10,1000"),
  documents = list("BENCH_DOCUMENT_BYTES", "0,1024"),
  selectivities = list("BENCH_SELECTIVITIES", "1,0.01");
const warmups = Number(process.env.BENCH_WARMUP ?? 1);
const repeats = Number(process.env.BENCH_REPEATS ?? 3),
  driver = process.env.BENCH_DRIVER ?? "memory";
if (
  ![...sizes, ...cards, repeats].every((n) => Number.isSafeInteger(n) && n > 0) ||
  !Number.isSafeInteger(warmups) ||
  warmups < 0 ||
  !documents.every((n) => Number.isSafeInteger(n) && n >= 0) ||
  !selectivities.every((n) => n > 0 && n <= 1)
)
  throw new Error("Invalid aggregation benchmark settings");
const quantile = (values, q) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.ceil(values.length * q) - 1)];
const canonical = (rows) =>
  JSON.stringify([...rows].sort((a, b) => (a.group ?? 0) - (b.group ?? 0)));
console.log(
  JSON.stringify({
    driver,
    sizes,
    cards,
    documents,
    selectivities,
    repeats,
    node: process.version,
    coreSha256: createHash("sha256")
      .update(readFileSync(new URL("../packages/core/dist/index.js", import.meta.url)))
      .digest("hex"),
    memorySamplingMs: 5,
    warmups,
    cache: "query-local page caches; OS/provider caches uncontrolled",
    liveS3ObjectsRetained: driver === "s3",
  }),
);

async function dataset(size, cardinality, documentBytes) {
  let storage, directory;
  if (driver === "memory")
    storage = new MemoryStorageDriver({
      maxEntries: size * 8 + 100000,
      maxStoredBytes: Math.max(256 * 1024 ** 2, size * (documentBytes + 8192)),
    });
  else if (driver === "disk") {
    const { AsyncDiskStorageDriver } = await import("../packages/storage-disk/dist/index.js");
    directory = await mkdtemp(join(tmpdir(), "duraxis-aggregate-bench-"));
    storage = await AsyncDiskStorageDriver.open({ directory });
  } else if (driver === "s3") {
    if (process.env.DURAXIS_S3_INTEGRATION !== "1" || !process.env.DURAXIS_S3_TEST_BUCKET)
      throw new Error("Live S3 requires explicit opt-in and a test bucket");
    const { S3StorageDriver } = await import("../packages/storage-s3/dist/index.js");
    storage = new S3StorageDriver({
      bucket: process.env.DURAXIS_S3_TEST_BUCKET,
      prefix: `duraxis-aggregate-benchmark/${randomUUID()}`,
      client: {
        region: process.env.DURAXIS_S3_TEST_REGION ?? "us-east-1",
        ...(process.env.DURAXIS_S3_TEST_ENDPOINT
          ? {
              endpoint: process.env.DURAXIS_S3_TEST_ENDPOINT,
              forcePathStyle: process.env.DURAXIS_S3_TEST_PATH_STYLE === "1",
            }
          : {}),
      },
    });
  } else throw new Error("Choose memory, disk or s3");
  const db = new DuraxisDatabase({
    storage,
    resources: {
      maxQueryWorkingBytes: 256 * 1024 ** 2,
      maxDatabaseWorkingBytes: 1024 * 1024 ** 2,
      maxTransactionDurationMs: 3600000,
      maxQueryDurationMs: 3600000,
      maxSnapshotLifetimeMs: 3600000,
      maxAggregateGroups: 1000000,
    },
  });
  try {
    const seedStart = performance.now();
    await db.defineCollection({
      name: "aggregate_bench",
      fields: {
        id: { type: "number", primary: true },
        cohort: { type: "number", required: true },
        value: { type: "number", required: true },
        payload: { type: "string", required: true },
      },
      indexes: [
        {
          name: "cohort_value",
          unique: false,
          fields: [
            { field: "cohort", order: "ASC" },
            { field: "value", order: "DESC" },
          ],
        },
      ],
    });
    const payload = "x".repeat(documentBytes);
    for (let offset = 0; offset < size; offset += 1000) {
      await db.transaction(async (tx) => {
        for (let id = offset; id < Math.min(size, offset + 1000); id++)
          await tx.insertDocument("aggregate_bench", {
            id,
            cohort: Math.floor((id * cardinality) / size),
            value: id % 101,
            payload,
          });
      });
      if (offset % 100000 === 0) console.error(`Seeded ${Math.min(size, offset + 1000)}/${size}`);
    }
    console.log(
      JSON.stringify({
        event: "seed",
        size,
        cardinality,
        documentBytes,
        latencyMs: performance.now() - seedStart,
        storageUsage: storage.getResourceUsage?.(),
      }),
    );
    for (const selectivity of selectivities)
      for (const grouped of [false, true]) {
        const query = {
          collection: "aggregate_bench",
          where: {
            type: "comparison",
            field: "cohort",
            operator: "gte",
            value: Math.floor(cardinality * (1 - selectivity)),
          },
          aggregation: {
            groupBy: grouped ? ["cohort"] : [],
            select: [
              ...(grouped
                ? [{ alias: "group", expression: { type: "field", field: "cohort" } }]
                : []),
              { alias: "n", expression: count() },
              { alias: "total", expression: sum("value") },
            ],
          },
        };
        let expected;
        const modes = [
          "manual-js",
          ...(!grouped ? ["scalar"] : []),
          "hash",
          "stream",
          "index-only",
        ].filter(
          (mode) => !process.env.BENCH_MODE || process.env.BENCH_MODE.split(",").includes(mode),
        );
        for (const strategy of modes) {
          async function execute(measured) {
            return db.transaction(async (tx) => {
              const context = tx.createQueryContext();
              let heap = process.memoryUsage().heapUsed,
                rss = process.memoryUsage().rss;
              const sample = () => {
                const m = process.memoryUsage();
                heap = Math.max(heap, m.heapUsed);
                rss = Math.max(rss, m.rss);
              };
              const before = storage.getMetrics(),
                cpu = process.cpuUsage(),
                start = performance.now();
              let firstResultMs = null;
              const timer = measured ? setInterval(sample, 5) : undefined;
              try {
                const plan = new RuleBasedPlanner().plan(query, context.catalog, context.limits);
                let rows;
                if (strategy === "manual-js") {
                  const groups = new Map(),
                    memory = context.resources.reserve({});
                  try {
                    for await (const row of new Filter(
                      new PlanCompiler().compile(
                        { ...plan, aggregation: undefined },
                        context.catalog,
                      ),
                      query.where,
                      query.collection,
                    ).execute(context)) {
                      const key = grouped ? row.document.cohort : 0;
                      let group = groups.get(key);
                      if (!group) {
                        memory.resize({ workingBytes: (groups.size + 1) * 128 });
                        groups.set(
                          key,
                          (group = { ...(grouped ? { group: key } : {}), n: 0, total: 0 }),
                        );
                      }
                      group.n++;
                      group.total += row.document.value;
                    }
                    rows = [...groups.values()];
                    if (!grouped && !rows.length) rows = [{ n: 0, total: null }];
                    firstResultMs = performance.now() - start;
                  } finally {
                    memory.release();
                  }
                } else {
                  const source = new PlanCompiler().compile(
                    strategy === "index-only" ? plan : { ...plan, aggregation: undefined },
                    context.catalog,
                  );
                  const factory =
                    strategy === "index-only"
                      ? undefined
                      : (input, schema) =>
                          strategy === "scalar"
                            ? new ScalarAggregate(input, query.aggregation, schema)
                            : strategy === "hash"
                              ? new HashAggregate(input, query.aggregation, schema)
                              : new StreamAggregate(
                                  input,
                                  query.aggregation,
                                  schema,
                                  plan.aggregation.groupOrder,
                                );
                  rows = [];
                  for await (const row of new QueryExecutor().raw(
                    context,
                    query,
                    source,
                    plan,
                    factory,
                  )) {
                    firstResultMs ??= performance.now() - start;
                    rows.push(row);
                  }
                  if (strategy === "index-only" && context.metrics.documentsFetched !== 0)
                    throw new Error("Covered query fetched documents");
                }
                const latencyMs = performance.now() - start,
                  used = process.cpuUsage(cpu),
                  after = storage.getMetrics();
                sample();
                const actual = canonical(rows);
                expected ??= actual;
                if (actual !== expected)
                  throw new Error(`Aggregation benchmark mismatch: ${strategy}`);
                return {
                  latencyMs,
                  timeToFirstResultMs: firstResultMs,
                  resultRows: rows.length,
                  inputRows: rows.reduce((n, row) => n + row.n, 0),
                  cpuUserUs: used.user,
                  cpuSystemUs: used.system,
                  peakHeap: heap,
                  peakRss: rss,
                  storageReads: after.reads - before.reads,
                  bytesRead: after.bytesRead - before.bytesRead,
                  indexEntriesExamined: context.metrics.entriesExamined,
                  documentsFetched: context.metrics.documentsFetched,
                };
              } finally {
                if (timer) clearInterval(timer);
                context.close();
              }
            });
          }
          for (let warmup = 0; warmup < warmups; warmup++) await execute(false);
          const samples = [];
          for (let repeat = 0; repeat < repeats; repeat++) {
            global.gc?.();
            samples.push(await execute(true));
          }
          const latencies = samples.map((sample) => sample.latencyMs);
          console.log(
            JSON.stringify({
              driver,
              size,
              cardinality,
              documentBytes,
              selectivity,
              grouped,
              strategy,
              p50: quantile(latencies, 0.5),
              p95: quantile(latencies, 0.95),
              p99: quantile(latencies, 0.99),
              throughputRowsPerSecond:
                (samples.reduce((n, s) => n + s.inputRows, 0) /
                  samples.reduce((n, s) => n + s.latencyMs, 0)) *
                1000,
              samples,
            }),
          );
        }
      }
  } finally {
    await db.close({ closeStorage: true });
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
for (const size of sizes)
  for (const cardinality of cards)
    for (const documentBytes of documents) {
      global.gc?.();
      await dataset(size, cardinality, documentBytes);
    }
