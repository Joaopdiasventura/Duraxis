// Codec microbenchmark only. This does not measure a composed APSE database.
import { createServer } from "vite";
import { writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { cpus } from "node:os";

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: "custom",
});
try {
  const { compileLayout, LayoutSnapshot } = await server.ssrLoadModule(
    "/packages/core/src/physical/strategies/adaptive/layout.ts",
  );
  const { encodeBinaryRecord, decodeBinaryRecord } = await server.ssrLoadModule(
    "/packages/core/src/physical/strategies/adaptive/records.ts",
  );
  const { adaptivePages } = await server.ssrLoadModule(
    "/packages/core/src/physical/strategies/adaptive/pages.ts",
  );
  const { encodeNode, decodeNode } = await server.ssrLoadModule(
    "/packages/core/src/physical/strategies/classic/indexes/page-codec.ts",
  );
  const schema = {
    name: "items",
    fields: {
      id: { type: "string", primary: true },
      count: { type: "number" },
      active: { type: "boolean" },
      text: { type: "string" },
      data: { type: "json" },
    },
    indexes: [],
  };
  const layout = compileLayout(schema),
    snapshot = new LayoutSnapshot([layout]);
  const document = {
    id: "item-0001",
    count: 15,
    active: true,
    text: "ASCII workload text ".repeat(100),
    data: { category: "a", tags: ["x", "y"] },
  };
  const classic = Buffer.from(JSON.stringify(document)),
    adaptive = encodeBinaryRecord(layout, document);
  const node = {
    type: "leaf",
    keys: Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(8, "0")),
    values: Array.from({ length: 32 }, () =>
      Buffer.from("index value".repeat(6)).toString("base64"),
    ),
  };
  const classicPage = encodeNode(node),
    adaptivePage = adaptivePages.encode(node);
  const iterations = 2000;
  let sink;
  function measure(name, operation) {
    for (let i = 0; i < 200; i++) sink = operation();
    const samples = [];
    const started = performance.now();
    for (let i = 0; i < iterations; i++) {
      const start = performance.now();
      sink = operation();
      samples.push((performance.now() - start) * 1000);
    }
    const elapsed = performance.now() - started;
    samples.sort((a, b) => a - b);
    return {
      name,
      iterations,
      p50Us: samples[Math.floor(iterations * 0.5)],
      p95Us: samples[Math.floor(iterations * 0.95)],
      p99Us: samples[Math.floor(iterations * 0.99)],
      operationsPerSecond: iterations / (elapsed / 1000),
    };
  }
  const results = [
    measure("CPSE JSON record encode", () => Buffer.from(JSON.stringify(document))),
    measure("APSE DBF record encode including layout identity and integrity", () =>
      encodeBinaryRecord(layout, document),
    ),
    measure("CPSE JSON record decode", () => JSON.parse(classic.toString("utf8"))),
    measure("APSE DBF record decode including snapshot resolution and integrity", () =>
      decodeBinaryRecord(adaptive.bytes, adaptive.reference, snapshot),
    ),
    measure("CPSE page encode", () => encodeNode(node)),
    measure("APSE DBP page encode", () => adaptivePages.encode(node)),
    measure("CPSE page decode", () => decodeNode(classicPage)),
    measure("APSE DBP page decode", () => adaptivePages.decode(adaptivePage)),
  ];
  const report = {
    sources: Object.fromEntries(
      ["binary", "values", "layout", "records", "pages"].map((name) => {
        const path = `packages/core/src/physical/strategies/adaptive/${name}.ts`;
        return [path, createHash("sha256").update(readFileSync(path)).digest("hex")];
      }),
    ),
    measuredAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    cpu: cpus()[0]?.model,
    methodology:
      "Single-process Vite SSR module microbenchmark, 200 warmup and 2000 timed operations each; performance.now wall time; no driver I/O. CPSE record operations exclude outer reference integrity while DBF includes integrity and layout work. These costs differ and are labeled. No database latency, billing or end-to-end throughput claims.",
    bytes: {
      classicRecord: classic.length,
      adaptiveRecord: adaptive.bytes.length,
      classicPage: classicPage.length,
      adaptivePage: adaptivePage.length,
    },
    results,
    limitations: [
      "One ASCII-heavy synthetic document and one leaf page",
      "No database, storage requests, transfer, memory, migrations, reorganization or workload qualification",
      "No production defaults established",
      "Runtime JIT, sequential execution and host load can affect timings",
    ],
  };
  if (!sink) throw Error("Missing benchmark result");
  const output = process.argv[2];
  if (output) writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  await server.close();
}
