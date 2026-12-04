import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export const exampleNames = ["core", "standalone", "nestjs", "disk", "migration", "rest-api"];
export const readmeFiles = [
  "README.md",
  ...[
    "core",
    "orm",
    "nestjs",
    "migrations",
    "cli",
    "storage",
    "storage-memory",
    "storage-disk",
    "storage-s3",
  ].map((n) => `packages/${n}/README.md`),
];
export function exampleFingerprints(root = process.cwd()) {
  const hash = (text) => createHash("sha256").update(text).digest("hex");
  const fingerprints = {};
  for (const name of exampleNames)
    fingerprints[`docs/examples/${name}.ts`] = hash(
      readFileSync(`${root}/docs/examples/${name}.ts`, "utf8"),
    );
  for (const file of readmeFiles) {
    let index = 0;
    for (const match of readFileSync(`${root}/${file}`, "utf8").matchAll(
      /^```(?:ts|typescript)\s*\n([\s\S]*?)^```/gm,
    ))
      if (/^import /m.test(match[1]))
        fingerprints[`${file}#complete-example-${index++}`] = hash(match[1]);
  }
  return fingerprints;
}
