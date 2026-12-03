import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { DuraxisDatabase, StreamAggregate, count, sum } from "../packages/core/dist/index.js";
import { MemoryStorageDriver } from "../packages/storage-memory/dist/index.js";

// Isolate grouping CPU from persisted reads and dataset seeding. No input array is retained.
const size = Number(process.env.BENCH_SIZE ?? 1000000);
const cardinality = Number(process.env.BENCH_CARDINALITIES ?? 1000);
const repeats = Number(process.env.BENCH_REPEATS ?? 5);
if (![size, cardinality, repeats].every((value) => Number.isSafeInteger(value) && value > 0))
  throw new Error("Invalid operator benchmark settings");
const baselinePath = process.env.BASELINE_CORE_PATH;
const Before = baselinePath
  ? (await import(pathToFileURL(resolve(baselinePath)).href)).StreamAggregate
  : undefined;
console.log(
  JSON.stringify({
    size,
    cardinality,
    repeats,
    storage: "synthetic ordered input; no persisted records",
    baselineSha256: baselinePath
      ? createHash("sha256").update(readFileSync(baselinePath)).digest("hex")
      : null,
    currentSha256: createHash("sha256")
      .update(readFileSync(new URL("../packages/core/dist/index.js", import.meta.url)))
      .digest("hex"),
  }),
);
const db = new DuraxisDatabase({
  storage: new MemoryStorageDriver(),
  resources: {
    maxQueryDurationMs: 600000,
    maxTransactionDurationMs: 600000,
  },
});
try {
  await db.defineCollection({
    name: "operator_bench",
    fields: {
      id: { type: "number", primary: true },
      cohort: { type: "number", required: true },
      value: { type: "number", required: true },
    },
    indexes: [],
  });
  const aggregation = {
    groupBy: ["cohort"],
    select: [
      { alias: "n", expression: count() },
      { alias: "total", expression: sum("value") },
    ],
  };
  const input = {
    name: "SyntheticOrderedRows",
    async *execute() {
      for (let id = 0; id < size; id++)
        yield { id, document: { cohort: Math.floor((id * cardinality) / size), value: id % 101 } };
    },
  };
  let expected;
  for (const [label, Operator] of [
    ["before", Before],
    ["current", StreamAggregate],
  ]) {
    if (!Operator) continue;
    const samples = [];
    for (let sample = -1; sample < repeats; sample++) {
      global.gc?.();
      const measurement = await db.transaction(async (tx) => {
        const context = tx.createQueryContext(),
          start = performance.now(),
          cpu = process.cpuUsage();
        let groups = 0,
          n = 0,
          total = 0,
          first;
        try {
          for await (const row of new Operator(
            input,
            aggregation,
            context.catalog.get("operator_bench"),
            [{ field: "cohort", direction: "ASC" }],
          ).execute(context)) {
            first ??= performance.now() - start;
            groups++;
            n += row.n;
            total += row.total;
          }
          const result = JSON.stringify({ groups, n, total });
          expected ??= result;
          if (result !== expected) throw new Error("Operator result mismatch");
          return {
            latencyMs: performance.now() - start,
            timeToFirstResultMs: first,
            cpu: process.cpuUsage(cpu),
            groups,
            n,
            total,
          };
        } finally {
          context.close();
        }
      });
      if (sample >= 0) samples.push(measurement);
    }
    const times = samples.map((sample) => sample.latencyMs).sort((a, b) => a - b);
    console.log(
      JSON.stringify({ strategy: label, p50: times[Math.floor(times.length / 2)], samples }),
    );
  }
} finally {
  await db.close();
}
