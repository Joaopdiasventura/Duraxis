// Integrated, sequential database benchmark. Run after pnpm build; no real S3 claims.
import { DuraxisDatabase } from "../packages/core/dist/index.js";
import { MemoryStorageDriver } from "../packages/storage-memory/dist/index.js";
import { AsyncDiskStorageDriver } from "../packages/storage-disk/dist/index.js";
import { S3StorageDriver } from "../packages/storage-s3/dist/index.js";
import {
  FakeS3Transport,
  testOptions,
} from "../packages/storage-s3/src/__test__/fake-s3.transport.ts";
import { build } from "vite";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir, cpus } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

const iterations = Number(process.env.APSE_RUNTIME_SAMPLES ?? 30),
  count = Number(process.env.APSE_RUNTIME_RECORDS ?? 64);
const backends = (process.env.APSE_RUNTIME_DRIVERS ?? "memory,disk,s3-test-transport").split(",");
if (
  backends.includes("s3-live") &&
  (process.env.DURAXIS_S3_INTEGRATION !== "1" || !process.env.DURAXIS_S3_TEST_BUCKET)
)
  throw Error(
    "s3-live requires DURAXIS_S3_INTEGRATION=1 and DURAXIS_S3_TEST_BUCKET; no live requests were made",
  );
const livePrefix = `duraxis-apse-benchmark/${randomUUID()}`;
const customEndpoint = Boolean(
  process.env.DURAXIS_S3_TEST_ENDPOINT ||
  process.env.AWS_ENDPOINT_URL ||
  process.env.AWS_ENDPOINT_URL_S3,
);
if (
  ![iterations, count].every(
    (number) => Number.isSafeInteger(number) && number >= 5 && number <= 1000,
  )
)
  throw Error("Invalid benchmark bounds");
const output = resolve(process.argv[2] ?? "docs/architecture/apse/runtime-benchmark.json");
await mkdir(resolve(".cache/apse-runtime-benchmark"), { recursive: true });
const bundle = await build({
  configFile: false,
  logLevel: "error",
  build: {
    write: false,
    minify: false,
    target: "node24",
    lib: { entry: "scripts/apse-runtime-benchmark-entry.ts", formats: ["es"] },
    rollupOptions: { external: (id) => id.startsWith("node:") },
  },
});
const chunks = Array.isArray(bundle) ? bundle.flatMap((result) => result.output) : bundle.output;
const entry = resolve(".cache/apse-runtime-benchmark/inspect.mjs");
await writeFile(entry, chunks.find((chunk) => chunk.type === "chunk" && chunk.isEntry).code);
const { inspectPhysical } = await import(pathToFileURL(entry).href);
const modes = [
  { name: "cpse-json" },
  { name: "cpse-segmented", recordFormat: "segmented" },
  ...["compact", "grouped", "selective"].map((policy) => ({
    name: `apse-${policy}`,
    physicalStorage: { strategy: "adaptive", records: { policy } },
  })),
  {
    name: "apse-adaptive",
    physicalStorage: {
      strategy: "adaptive",
      records: { policy: "compact" },
      indexes: {
        policy: "adaptive",
        pageBytes: { min: 4096, target: 16384, max: 65536 },
        maintenance: { mode: "manual" },
      },
    },
  },
];
const directory = await mkdtemp(join(tmpdir(), "duraxis-apse-bench-"));
const requireS3 = createRequire(new URL("../packages/storage-s3/package.json", import.meta.url));
const { S3Client } = requireS3("@aws-sdk/client-s3"),
  originalSend = S3Client.prototype.send;
const fingerprint = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const fingerprints = {};
async function fingerprintTree(path) {
  for (const item of await readdir(path, { withFileTypes: true })) {
    const name = join(path, item.name);
    if (item.isDirectory()) await fingerprintTree(name);
    else if (/\.(ts|mjs|json)$/.test(name) && !name.includes("__test__"))
      fingerprints[name.replaceAll("\\", "/")] = await fingerprint(name);
  }
}
await fingerprintTree("packages/core/src");
for (const path of [
  "scripts/bench-apse-runtime.mjs",
  "scripts/apse-runtime-benchmark-entry.ts",
  "packages/core/dist/index.js",
  "packages/storage-memory/dist/index.js",
  "packages/storage-disk/dist/index.js",
  "packages/storage-s3/dist/index.js",
])
  fingerprints[path] = await fingerprint(path);
const report = {
  date: new Date().toISOString(),
  runtime: process.version,
  platform: `${process.platform}/${process.arch}`,
  cpu: cpus()[0]?.model,
  iterations,
  records: count,
  fingerprints,
  methodology:
    "Sequential owners, default equal resource limits, complete immutable SHA-256 verification for full reads; authenticated selected groups/fields for projections. Mixed small/sparse/Unicode/wide/64KiB records. Warm caches, no timed validation/inventory. Percentiles are empirical operation samples; process CPU includes all engine/driver work. s3-test-transport is an in-process SDK test transport with no network latency or real billing; s3-live is separately opt-in and identifies custom endpoints. Core bytes exclude driver envelopes; physical read/write byte deltas include driver envelopes. Amplification divides physical bytes by returned logical JSON bytes (reads) or operation input JSON bytes (writes; deletes use identifier bytes); includes indexes and retained CoW history. Common-workload storage is inventoried before APSE-only maintenance. No GC.",
  pricing: {
    readRequestUsd: 0.0000004,
    writeRequestUsd: 0.000005,
    transferredGbUsd: 0.09,
    note: "Illustrative explicit assumptions, not a provider quote or measured billing; estimates only for S3 test transport.",
  },
  results: [],
};
function measured(driver) {
  const totals = { requests: 0, reads: 0, writes: 0, readBytes: 0, writeBytes: 0 };
  return {
    totals,
    storage: new Proxy(driver, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        if (key === "get" || key === "getRange")
          return async (...args) => {
            const result = await value.apply(target, args);
            totals.reads += result?.physicalRequests ?? 1;
            totals.requests += result?.physicalRequests ?? 1;
            totals.readBytes += result?.physicalBytesRead ?? result?.data.length ?? 0;
            return result;
          };
        if (key === "put")
          return async (...args) => {
            const before = driver.getMetrics?.().bytesWritten ?? 0,
              result = await value.apply(target, args);
            totals.writes++;
            totals.requests++;
            totals.writeBytes += driver.getMetrics
              ? driver.getMetrics().bytesWritten - before
              : args[1].length;
            return result;
          };
        return typeof value === "function" ? value.bind(target) : value;
      },
    }),
  };
}
try {
  for (const backend of backends)
    for (const mode of modes) {
      if (!["memory", "disk", "s3-test-transport", "s3-live"].includes(backend))
        throw Error("Unsupported benchmark driver");
      const transport = new FakeS3Transport();
      S3Client.prototype.send =
        backend === "s3-test-transport"
          ? function (command) {
              return transport.send(command);
            }
          : originalSend;
      const driver =
        backend === "memory"
          ? new MemoryStorageDriver()
          : backend === "disk"
            ? await AsyncDiskStorageDriver.open({ directory: join(directory, mode.name) })
            : new S3StorageDriver(
                backend === "s3-live"
                  ? {
                      bucket: process.env.DURAXIS_S3_TEST_BUCKET,
                      prefix: `${livePrefix}/${mode.name}`,
                      ownership: "exclusive",
                      client: {
                        region: process.env.DURAXIS_S3_TEST_REGION ?? "us-east-1",
                        ...(process.env.DURAXIS_S3_TEST_ENDPOINT
                          ? { endpoint: process.env.DURAXIS_S3_TEST_ENDPOINT }
                          : {}),
                        forcePathStyle: process.env.DURAXIS_S3_TEST_PATH_STYLE === "1",
                      },
                    }
                  : testOptions,
              );
      const tracked = measured(driver),
        options = {
          storage: tracked.storage,
          recordFormat: mode.recordFormat,
          physicalStorage: mode.physicalStorage,
          optimizer: {
            strategy: "cost-based",
            objective: "memory",
            statistics: { autoAnalyze: false, persist: false },
          },
        },
        db = new DuraxisDatabase(options);
      const remotePrefix = `${livePrefix}/${mode.name}`,
        physicalRemotePrefix = `__duraxis_stable_v1/${Buffer.from(remotePrefix + "/").toString("base64url")}/`;
      if (backend === "s3-live")
        process.stderr.write(
          `Isolated live benchmark prefix: ${physicalRemotePrefix}; retained for operator inspection/cleanup\n`,
        );
      const result = {
        backend,
        mode: mode.name,
        workloads: [],
        ...(backend === "s3-live"
          ? {
              serviceEvidence: customEndpoint
                ? "configured live endpoint; provider identity not asserted"
                : "AWS S3 live SDK requests",
              remotePrefix,
              physicalRemotePrefix,
              remoteDataDisposition:
                "Retained in the isolated generated prefix for operator inspection/cleanup; runtime ownership is closed",
            }
          : {}),
      };
      try {
        const schema = {
          name: "rows",
          allowAdditionalFields: false,
          fields: {
            id: { type: "number", primary: true },
            group: { type: "number" },
            name: { type: "string", nullable: true },
            body: { type: "string" },
            nested: { type: "json" },
            ...Object.fromEntries(
              ["a", "b", "c", "d", "e", "f"].map((name) => [name, { type: "number" }]),
            ),
          },
          indexes: [{ name: "group", field: "group", unique: false }],
        };
        Object.assign(
          schema.fields,
          Object.fromEntries(
            Array.from({ length: 64 }, (_, index) => [`wide${index}`, { type: "string" }]),
          ),
        );
        await db.defineCollection(schema);
        const document = (id) =>
          id % 5 === 1
            ? { id, group: id % 4 }
            : {
                id,
                group: id % 4,
                a: 1,
                b: 2,
                c: 3,
                d: 4,
                e: 5,
                f: 6,
                ...(id % 5 ? { name: id % 3 ? `é😀-${id}` : null } : {}),
                body:
                  id % 5 === 2
                    ? "é😀漢字\ud800".repeat(64)
                    : "x".repeat([32, 0, 128, 8192, 65536][id % 5]),
                nested: { id, flags: [true, null, "unicode-\ud800"] },
                ...(id % 5 === 3
                  ? Object.fromEntries(
                      Array.from({ length: 64 }, (_, index) => [
                        `wide${index}`,
                        `field-${index}-${id}`,
                      ]),
                    )
                  : {}),
              };
        await db.transaction(async (tx) => {
          for (let id = 0; id < count; id++) await tx.insertDocument("rows", document(id));
        });
        await db.getDocument("rows", 0);
        async function measure(name, operation, samples = iterations, inputSize) {
          const latencies = [],
            before = { ...tracked.totals },
            rss = process.memoryUsage().rss;
          let peakRss = rss,
            peakHeap = process.memoryUsage().heapUsed;
          let cpuUs = 0,
            logicalResultBytes = 0,
            logicalInputBytes = 0;
          const metrics = {
            projectedDocumentReads: 0,
            fullDocumentReads: 0,
            directoryCacheHits: 0,
            rangeRequests: 0,
            fieldsDecoded: 0,
            physicalBytesRead: 0,
          };
          for (let i = 0; i < samples; i++) {
            logicalInputBytes += inputSize?.(i) ?? 0;
            const cpu = process.cpuUsage(),
              start = performance.now();
            const returned = await operation(i, (values) => {
              for (const field of Object.keys(metrics)) metrics[field] += values[field] ?? 0;
            });
            latencies.push(performance.now() - start);
            const used = process.cpuUsage(cpu);
            cpuUs += used.user + used.system;
            if (
              [
                "point",
                "range",
                "projection",
                "join",
                "aggregate",
                "point-after-reorganization",
                "projection-after-reorganization",
              ].includes(name)
            )
              logicalResultBytes += Buffer.byteLength(JSON.stringify(returned) ?? "null");
            peakRss = Math.max(peakRss, process.memoryUsage().rss);
            peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
          }
          const elapsed = latencies.reduce((sum, time) => sum + time, 0),
            requests = Object.fromEntries(
              Object.keys(before).map((key) => [key, tracked.totals[key] - before[key]]),
            );
          latencies.sort((a, b) => a - b);
          result.workloads.push({
            name,
            samples,
            p50Ms: latencies[Math.floor((samples - 1) * 0.5)],
            p95Ms: latencies[Math.floor((samples - 1) * 0.95)],
            p99Ms: latencies[Math.floor((samples - 1) * 0.99)],
            operationsPerSecond: (samples / elapsed) * 1000,
            cpuUs,
            logicalResultBytes,
            logicalInputBytes,
            ...(logicalResultBytes
              ? { readAmplification: requests.readBytes / logicalResultBytes }
              : {}),
            ...(logicalInputBytes
              ? { writeAmplification: requests.writeBytes / logicalInputBytes }
              : {}),
            peakRssBytes: peakRss,
            peakHeapBytes: peakHeap,
            ...requests,
            metrics,
            ...(backend === "s3-test-transport" || backend === "s3-live"
              ? {
                  estimatedUsdPerOperation:
                    (requests.reads * report.pricing.readRequestUsd +
                      requests.writes * report.pricing.writeRequestUsd +
                      ((requests.readBytes + requests.writeBytes) / 1e9) *
                        report.pricing.transferredGbUsd) /
                    samples,
                }
              : {}),
          });
        }
        await measure("point", (i) => db.getDocument("rows", i % count));
        await measure("range", (i, onMetrics) =>
          db.queryAll(
            {
              collection: "rows",
              where: { type: "comparison", field: "group", operator: "eq", value: i % 4 },
              orderBy: [{ field: "$id", direction: "ASC" }],
              limit: 8,
            },
            { onMetrics },
          ),
        );
        await measure("projection", (i, onMetrics) =>
          db.queryAll(
            {
              collection: "rows",
              where: { type: "comparison", field: "$id", operator: "eq", value: i % count },
              projection: ["name"],
            },
            { onMetrics },
          ),
        );
        await measure("join", (i, onMetrics) =>
          db.aggregateAll(
            {
              collection: "rows",
              alias: "r",
              where: { type: "comparison", field: "r.$id", operator: "eq", value: i % count },
              joins: [
                {
                  type: "inner",
                  source: "r",
                  alias: "s",
                  collection: "rows",
                  keys: [{ source: "group", target: "group" }],
                },
              ],
              relational: {
                select: [
                  { type: "field", field: "r.name", alias: "name" },
                  { type: "field", field: "s.name", alias: "related" },
                ],
              },
            },
            { onMetrics },
          ),
        );
        await measure("aggregate", (_i, onMetrics) =>
          db.aggregateAll(
            {
              collection: "rows",
              relational: {
                select: [
                  { type: "aggregate", function: "count", field: "*", alias: "count" },
                  { type: "aggregate", function: "sum", field: "a", alias: "sum" },
                ],
              },
            },
            { onMetrics },
          ),
        );
        await measure(
          "insert",
          (i) => db.transaction((tx) => tx.insertDocument("rows", document(count + i))),
          iterations,
          (i) => Buffer.byteLength(JSON.stringify(document(count + i))),
        );
        await measure(
          "update-index",
          (i) =>
            db.transaction((tx) =>
              tx.updateDocument("rows", i % count, { group: (i + 1) % 4, name: `updated-${i}` }),
            ),
          iterations,
          (i) => Buffer.byteLength(JSON.stringify({ group: (i + 1) % 4, name: `updated-${i}` })),
        );
        await measure(
          "delete",
          (i) => db.transaction((tx) => tx.deleteDocument("rows", count + i)),
          iterations,
          (i) => Buffer.byteLength(String(count + i)),
        );
        await measure(
          "batch",
          (i) =>
            db.transaction(async (tx) => {
              for (let n = 0; n < 4; n++)
                await tx.upsertDocument("rows", document(count + iterations + i * 4 + n));
            }),
          Math.min(10, iterations),
          (i) =>
            [0, 1, 2, 3].reduce(
              (sum, n) =>
                sum + Buffer.byteLength(JSON.stringify(document(count + iterations + i * 4 + n))),
              0,
            ),
        );
        async function inventory() {
          let coreBytes = 0,
            objects = 0,
            pages = 0,
            pageBytes = 0,
            recordBytes = 0;
          for await (const info of driver.iterate("__duraxis/v1/")) {
            const value = await driver.get(info.key);
            if (!value) throw Error("Missing inventory value");
            objects++;
            coreBytes += value.data.length;
            if (info.key.includes("/indexes/")) {
              pages++;
              pageBytes += value.data.length;
            }
            if (info.key.includes("/objects/")) recordBytes += value.data.length;
          }
          return {
            coreBytes,
            objects,
            pages,
            pageBytes,
            recordAndAdministrativeObjectBytes: recordBytes,
            ...(backend === "s3-test-transport"
              ? {
                  driverEnvelopeBytes: [...transport.entries.values()].reduce(
                    (sum, entry) => sum + entry.body.length,
                    0,
                  ),
                }
              : {}),
          };
        }
        result.commonWorkloadsPersisted = await inventory();
        const logicalRows = await db.queryAll({
          collection: "rows",
          orderBy: [{ field: "$id", direction: "ASC" }],
        });
        const ordered = (value) =>
          Array.isArray(value)
            ? value.map(ordered)
            : value && typeof value === "object"
              ? Object.fromEntries(
                  Object.entries(value)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, item]) => [key, ordered(item)]),
                )
              : value;
        result.logicalBytes = Buffer.byteLength(JSON.stringify(logicalRows));
        result.logicalStateSha256 = createHash("sha256")
          .update(JSON.stringify(ordered(logicalRows)))
          .digest("hex");
        if (
          report.results.length &&
          result.logicalStateSha256 !== report.results[0].logicalStateSha256
        )
          throw Error("Differential benchmark state mismatch");
        if (mode.physicalStorage) {
          await measure(
            "record-reorganization",
            async () => {
              result.recordReorganization = await db.reorganizePhysicalRecords("rows", {
                authorize: true,
                ...(mode.name === "apse-adaptive" ? {} : { projectedFields: ["name"] }),
                expectedReads: 1000,
                maxRecords: 32,
              });
            },
            1,
          );
          for (let i = 0; i < 128; i++) await db.getDocument("rows", i % count);
          await measure(
            "index-reorganization",
            async () => {
              result.indexReorganization = await db.reorganizePhysicalIndex({
                authorize: true,
                index: "primary",
                targetPageBytes: 4096,
                maxBytes: 8 * 1024 * 1024,
              });
            },
            1,
          );
          await measure("point-after-reorganization", (i) => db.getDocument("rows", i % count));
          await measure("projection-after-reorganization", (i, onMetrics) =>
            db.queryAll(
              {
                collection: "rows",
                where: { type: "comparison", field: "$id", operator: "eq", value: i % count },
                projection: ["name"],
              },
              { onMetrics },
            ),
          );
        }
        result.resources = db.getMetrics().resources;
        result.physical = db.getMetrics().physical;
        await db.verifyIntegrity();
        const finalRows = await db.queryAll({
          collection: "rows",
          orderBy: [{ field: "$id", direction: "ASC" }],
        });
        if (
          createHash("sha256")
            .update(JSON.stringify(ordered(finalRows)))
            .digest("hex") !== result.logicalStateSha256
        )
          throw Error("Physical maintenance changed benchmark documents");
        result.structure = await inspectPhysical(options);
        result.persisted = await inventory();
        result.driverMetrics = driver.getMetrics();
      } finally {
        await db.close({ closeStorage: true });
      }
      report.results.push(result);
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, JSON.stringify(report, null, 2) + "\n");
      process.stdout.write(
        `${backend} ${mode.name}: ${result.workloads.length} measured workloads\n`,
      );
    }
} finally {
  S3Client.prototype.send = originalSend;
  if (dirname(directory) !== tmpdir() || !basename(directory).startsWith("duraxis-apse-bench-"))
    throw Error("Unsafe benchmark cleanup path");
  await rm(directory, { recursive: true, force: true });
}
