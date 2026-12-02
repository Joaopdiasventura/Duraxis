import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

const roots = ["README.md", "docs", "benchmarks", "packages"];
const markdown = [];
function visit(path) {
  if (path.endsWith(".md")) {
    markdown.push(path);
    return;
  }
  if (["node_modules", "dist", "coverage", "runs"].includes(path.split(/[\\/]/).at(-1))) return;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory()) visit(child);
    else if (entry.name.endsWith(".md")) markdown.push(child);
  }
}
for (const root of roots) visit(root);
let errors = 0;
for (const file of markdown) {
  const text = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "");
  for (const match of text.matchAll(/\]\((<?[^\s)>]+>?)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].replace(/^<|>$/g, "").split("#")[0].split("?")[0];
    if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
    let decoded;
    try {
      decoded = decodeURIComponent(target);
    } catch {
      decoded = target;
    }
    if (!existsSync(resolve(dirname(file), decoded))) {
      console.error(`${file}: missing ${target}`);
      errors++;
    }
  }
}
if (errors) process.exitCode = 1;
else
  console.log(
    `Validated local link targets in ${markdown.length} Markdown files (anchors excluded).`,
  );
