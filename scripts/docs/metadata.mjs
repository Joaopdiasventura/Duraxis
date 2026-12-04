import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
export const { parse } = createRequire(import.meta.resolve("vite"))("yaml");
export const baseline = "3d5f579df38c349682d99aff12e7e3a028be11bf";
export function documents(root = process.cwd()) {
  const records = [];
  function visit(dir) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${item.name}`;
      if (item.isDirectory()) visit(path);
      else if (path.endsWith(".md")) {
        const text = readFileSync(join(root, path), "utf8");
        const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
        if (match) records.push({ path, ...parse(match[1]) });
      }
    }
  }
  visit("docs");
  visit("website-context");
  return records.sort((a, b) => a.path.localeCompare(b.path));
}
export function frontmatter(metadata) {
  return `---\n${Object.entries(metadata)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join("\n")}\n---\n\n`;
}
