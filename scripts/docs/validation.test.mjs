import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validateMetadata,
  validateNavigation,
  validateHomepage,
  validateRedirects,
} from "./validate.mjs";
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
  documentType: "concept",
  visibility: "public",
  navigationGroup: "queries",
  prerequisites: [],
  nextSteps: [],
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
    { prerequisites: ["missing"] },
    { nextSteps: ["missing"] },
    { visibility: "secret" },
    { documentType: "unclassified" },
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

test("learning dependencies and classification are validated", () => {
  const second = {
    ...record,
    path: "docs/next.md",
    id: "next",
    slug: "/docs/next",
    prerequisites: ["topic"],
    nextSteps: [],
  };
  validateMetadata([{ ...record, nextSteps: ["next"] }, second], schema, packages);
  for (const change of [
    { prerequisites: ["absent"] },
    { nextSteps: ["absent"] },
    { visibility: "hidden" },
    { documentType: "unknown" },
  ])
    assert.throws(() => validateMetadata([{ ...record, ...change }, second], schema, packages));
});

test("navigation rejects reordered groups, private pages and missing references", () => {
  const nav = JSON.parse(readFileSync("website-context/navigation.json", "utf8"));
  const manifest = JSON.parse(readFileSync("website-context/content-manifest.json", "utf8"));
  validateNavigation(nav, manifest.documents);
  const empty = structuredClone(nav);
  empty.documentation.push({ category: "engineering-reports", documents: [] });
  assert.throws(() => validateNavigation(empty, manifest.documents));
  const reversed = structuredClone(nav);
  reversed.documentation.reverse();
  assert.throws(() => validateNavigation(reversed, manifest.documents), /order/);
  const invalid = structuredClone(nav);
  invalid.documentation[0].documents.push("unknown-id");
  assert.throws(() => validateNavigation(invalid, manifest.documents), /Unknown/);
  const privateRecords = structuredClone(manifest.documents);
  const chosen = privateRecords.find((doc) => doc.id === nav.documentation[0].documents[0]);
  chosen.visibility = "internal";
  assert.throws(() => validateNavigation(nav, privateRecords), /Internal/);
  chosen.visibility = "public";
  chosen.documentType = "historical";
  assert.throws(() => validateNavigation(nav, privateRecords), /Non-developer/);
});

test("homepage requires valid sections, public copy, capabilities and assets", () => {
  const home = readFileSync("website-context/homepage.md", "utf8");
  const assets = readFileSync("website-context/asset-requirements.md", "utf8");
  const sections = JSON.parse(
    readFileSync("website-context/homepage-sections.json", "utf8"),
  ).sections;
  const ids = new Set(
    JSON.parse(readFileSync("website-context/capabilities.json", "utf8")).capabilities.map(
      (c) => c.id,
    ),
  );
  validateHomepage(home, sections, assets, ids);
  assert.throws(() => validateHomepage(home, sections.slice(1), assets, ids), /Missing homepage/);
  assert.throws(() => validateHomepage(home, [...sections, sections[0]], assets, ids), /Duplicate/);
  assert.throws(
    () => validateHomepage(home + "Section ID: internal", sections, assets, ids),
    /Internal/,
  );
  const altered = structuredClone(sections);
  altered[0].asset = "bad-asset";
  assert.throws(() => validateHomepage(home, altered, assets, ids), /Unknown asset/);
  altered[0].asset = sections[0].asset;
  altered[0].capabilities = ["bad-capability"];
  assert.throws(() => validateHomepage(home, altered, assets, ids), /Unknown homepage capability/);
});
test("migration mapping rejects duplicates, missing targets, source URLs and anchors", () => {
  const mappings = JSON.parse(
    readFileSync("website-context/document-redirects.json", "utf8"),
  ).mappings;
  validateRedirects(process.cwd(), mappings);
  assert.throws(() => validateRedirects(process.cwd(), [...mappings, mappings[0]]), /Duplicate/);
  for (const change of [
    { to: "docs/missing.md" },
    { from: "docs/README.md" },
    { historicalUrl: "https://example.com/unknown" },
    {
      historicalUrl:
        "https://github.com/Joaopdiasventura/Duraxis/blob/" + "a".repeat(40) + "/docs/wrong.md",
    },
    {
      anchors: [
        { from: "same", to: mappings[0].anchors[0].to },
        { from: "same", to: mappings[0].anchors[0].to },
      ],
    },
    { anchors: [{ from: "old", to: "nonexistent-anchor" }] },
  ])
    assert.throws(() => validateRedirects(process.cwd(), [{ ...mappings[0], ...change }]));
});
