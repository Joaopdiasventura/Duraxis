import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateMetadata } from "./validate.mjs";
import { deriveEvidence } from "./evidence.mjs";
const schema = JSON.parse(readFileSync("website-context/metadata.schema.json", "utf8"));
const record = {
  path: "docs/topic.md",
  id: "topic",
  title: "Topic",
  description: "A documented mechanism.",
  category: "queries",
  audience: ["developers"],
  slug: "/docs/topic",
  order: 1,
  packages: ["@duraxis/core"],
  keywords: ["query"],
  related: [],
  baseline: "a".repeat(40),
  status: "current",
};
const packages = new Set(["@duraxis/core"]);
test("portable metadata accepts valid records and rejects duplicate identity/routes", () => {
  validateMetadata([record], schema, packages);
  assert.throws(
    () =>
      validateMetadata(
        [record, { ...record, path: "docs/other.md", slug: "/docs/other" }],
        schema,
        packages,
      ),
    /Duplicate ID/,
  );
  assert.throws(
    () =>
      validateMetadata(
        [record, { ...record, id: "other", path: "docs/other.md" }],
        schema,
        packages,
      ),
    /Duplicate slug/,
  );
});
test("metadata rejects invalid schema, package, category and related references", () => {
  for (const mutation of [
    { order: -1 },
    { category: "invented" },
    { packages: ["@duraxis/missing"] },
    { related: ["missing"] },
    { status: "published" },
    { slug: "relative" },
    { id: "Unsafe ID" },
    { unexpected: "field" },
  ])
    assert.throws(() => validateMetadata([{ ...record, ...mutation }], schema, packages));
  const absent = { ...record };
  delete absent.description;
  assert.throws(() => validateMetadata([absent], schema, packages));
});
test("performance claims derive from raw measurements and retain regressions", () => {
  const evidence = deriveEvidence(process.cwd());
  assert.ok(evidence.length >= 20);
  assert.ok(evidence.some((e) => e.improvements.latencyReductionPercent < 0));
  for (const item of evidence) {
    assert.equal(item.improvements.speedup, item.baseline.p50Ms / item.measured.p50Ms);
    if (item.baseline.logicalGets > 0)
      assert.equal(
        item.improvements.logicalGetReductionPercent,
        (1 - item.measured.logicalGets / item.baseline.logicalGets) * 100,
      );
    assert.ok(item.sources.length && item.methodology.repetitions >= 3);
  }
  const covered = evidence.find((e) => e.id === "aggregate-memory-10000-256");
  assert.equal(covered.measured.documentGets, 0);
  assert.equal(covered.baseline.logicalGets, 10664);
  assert.equal(covered.measured.logicalGets, 486);
});
