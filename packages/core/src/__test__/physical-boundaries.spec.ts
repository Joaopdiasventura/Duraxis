import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { expect, it } from "vitest";
const root = resolve(import.meta.dirname, "..");
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "__test__"
      ? []
      : e.isDirectory()
        ? walk(resolve(dir, e.name))
        : e.name.endsWith(".ts")
          ? [resolve(dir, e.name)]
          : [],
  );
const files = walk(root),
  source = new Map(
    files.map((p) => [relative(root, p).replaceAll("\\", "/"), readFileSync(p, "utf8")]),
  );
function dependencies(name: string) {
  const text = source.get(name)!;
  return [
    ...text.matchAll(
      /^(import\s+[^;]+?|export\s+(?:type\s+)?(?:\{[^}]+\}|\*)\s*)\s+from\s+["']([^"']+)["'];/gm,
    ),
  ]
    .filter((m) => m[2]!.startsWith("."))
    .map((m) => ({
      target: relative(
        root,
        resolve(root, dirname(name), m[2]!.replace(/\.js$/, ".ts")),
      ).replaceAll("\\", "/"),
      typeOnly:
        /^(?:import|export)\s+type\b/.test(m[1]!) ||
        (/^import\s*\{/.test(m[1]!) &&
          m[1]!
            .replace(/^import\s*\{|\}\s*$/g, "")
            .split(",")
            .filter((x) => x.trim())
            .every((x) => x.trim().startsWith("type "))),
    }));
}
const adapters = new Set([
  "catalog/collection-schema.ts",
  "catalog/segmented-record.ts",
  "commit/manifest.ts",
  "commit/commit-record.ts",
  "query/statistics/statistics-persistence.ts",
  "security/storage-key-manager.ts",
  "indexes/bptree/bptree-codec.ts",
  "indexes/bptree/bptree-node-store.ts",
  "commit/commit-coordinator.ts",
  "concurrency/record-lock-manager.ts",
  "concurrency/ownership-tables.ts",
  "transactions/transaction.ts",
  "relations/foreign-key-manager.ts",
  "query/planner/query-planning-service.ts",
  "indexes/bptree/bptree.ts",
  "indexes/bptree/bptree-validator.ts",
  "indexes/bptree/bptree-node-cache.ts",
]);
const roots = new Set(["database/duraxis-database.ts", "recovery/offline-recovery.ts"]);
it("enforces contracts, concrete strategies, composition roots and historical adapter boundaries", () => {
  const violations: string[] = [];
  for (const [name, text] of source) {
    if (name.startsWith("physical/contracts/")) {
      if (/\btypeof\b|\bPick\s*</.test(text))
        violations.push(`${name}: implementation-derived contract`);
      if (/classic-v1|RecordDirectory|FieldSegment|directoryBytes|segmented/.test(text))
        violations.push(`${name}: concrete format in contract`);
    }
    for (const dep of dependencies(name)) {
      if (
        name.startsWith("physical/contracts/") &&
        (dep.target.startsWith("physical/strategies/") ||
          dep.target.startsWith("physical/composition/") ||
          dep.target.startsWith("physical/compatibility/"))
      )
        violations.push(`${name} -> ${dep.target}`);
      if (!name.startsWith("physical/") && dep.target.startsWith("physical/strategies/"))
        violations.push(`${name}: direct concrete dependency`);
      if (
        !name.startsWith("physical/") &&
        dep.target.startsWith("physical/composition/") &&
        !roots.has(name)
      )
        violations.push(`${name}: composition outside a root`);
      if (
        !name.startsWith("physical/") &&
        dep.target.startsWith("physical/compatibility/") &&
        !adapters.has(name)
      )
        violations.push(`${name}: unapproved fallback/compatibility dependency`);
      if (
        !name.startsWith("physical/") &&
        !adapters.has(name) &&
        dep.target === "security/storage-key-manager.ts"
      )
        violations.push(`${name}: legacy key manager dependency`);
    }
    if (
      !name.startsWith("physical/") &&
      !adapters.has(name) &&
      /\b(?:RecordDirectory|FieldSegment|directoryBytes|payloadBytes|headerBytes|maxDirectoryBytes|segmentedReference|isSegmentedRecord)\b/.test(
        text,
      )
    )
      violations.push(`${name}: representation assumption`);
  }
  expect(violations).toEqual([]);
});
it("keeps all concrete runtime dependencies free of compatibility/composition cycles", () => {
  const violations: string[] = [];
  for (const name of source.keys())
    if (name.startsWith("physical/strategies/")) {
      const seen = new Set<string>();
      function visit(current: string, trace: string[]) {
        if (seen.has(current)) return;
        seen.add(current);
        for (const dep of dependencies(current).filter((x) => !x.typeOnly)) {
          if (
            dep.target.startsWith("physical/composition/") ||
            dep.target.startsWith("physical/compatibility/")
          )
            violations.push([...trace, dep.target].join(" -> "));
          else if (source.has(dep.target)) visit(dep.target, [...trace, dep.target]);
        }
      }
      visit(name, [name]);
    }
  expect(violations).toEqual([]);
});
it("restricts contracts to contracts and shared domain models", () => {
  const allowed = new Set([
    "commit/metadata-models.ts",
    "catalog/collection-schema-model.ts",
    "catalog/record-format.ts",
    "indexes/bptree/bptree-node.ts",
    "query/statistics/statistics.types.ts",
  ]);
  for (const name of source.keys())
    if (name.startsWith("physical/contracts/"))
      for (const dep of dependencies(name))
        expect(
          dep.target.startsWith("physical/contracts/") || allowed.has(dep.target),
          name + " -> " + dep.target,
        ).toBe(true);
});
it("has no implicit CPSE default in generic index propagation", () => {
  const text = source.get("physical/index-storage.ts")!;
  expect(text).not.toMatch(/classic|compatibility|composition/);
  expect(text).toContain("Missing physical index storage context");
});
