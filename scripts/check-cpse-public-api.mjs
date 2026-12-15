// Compare built public declarations with main, ignoring private implementation identity.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(new URL("../packages/cli/package.json", import.meta.url));
const ts = require("typescript");
const root = resolve(import.meta.dirname, "..");
if (!process.env.CPSE_BASELINE_CORE_PATH)
  throw Error("Set CPSE_BASELINE_CORE_PATH to the built main Core ESM module");
const baseline = resolve(process.env.CPSE_BASELINE_CORE_PATH);
const current = resolve(root, "packages/core/dist/index.js");
const oldRuntime = await import(pathToFileURL(baseline).href);
const newRuntime = await import(pathToFileURL(current).href);
assert.deepEqual(Object.keys(newRuntime).sort(), Object.keys(oldRuntime).sort());
for (const name of Object.keys(oldRuntime)) {
  const before = oldRuntime[name],
    after = newRuntime[name];
  if (typeof before !== "function") continue;
  assert.equal(after.name, before.name, `${name}: function identity name`);
  assert.equal(after.length, before.length, `${name}: constructor/function arity`);
  for (const [key, descriptor] of Object.entries(
    Object.getOwnPropertyDescriptors(before.prototype ?? {}),
  )) {
    const value = Object.getOwnPropertyDescriptor(after.prototype ?? {}, key)?.value;
    if (
      key !== "constructor" &&
      typeof descriptor.value === "function" &&
      typeof value === "function"
    )
      assert.equal(value.length, descriptor.value.length, `${name}.${key}: method arity`);
  }
}
mkdirSync(resolve(root, ".cache"), { recursive: true });
const output = mkdtempSync(resolve(root, ".cache/cpse-public-api-"));
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
for (const [label, entry] of [
  ["baseline", baseline],
  ["current", current],
]) {
  const directory = dirname(entry);
  for (const file of walk(directory).filter((f) => f.endsWith(".d.ts"))) {
    let source = readFileSync(file, "utf8");
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const edits = [];
    function visit(node) {
      if (
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.PrivateKeyword) ||
        (node.name && ts.isPrivateIdentifier(node.name))
      )
        edits.push([node.getFullStart(), node.end]);
      else ts.forEachChild(node, visit);
    }
    visit(ast);
    for (const [start, end] of edits.sort((a, b) => b[0] - a[0]))
      source = source.slice(0, start) + source.slice(end);
    source = source.replaceAll("protected ", "public ");
    // Compare symbol members using one identity; runtime exports are checked separately.
    if (label === "baseline")
      source = source.replace(/export declare const (\w+): unique symbol;/g, (_, name) => {
        const target = relative(
          dirname(join(output, label, relative(directory, file))),
          join(output, "current", relative(directory, file)),
        )
          .replaceAll("\\", "/")
          .replace(/\.d\.ts$/, ".js");
        return `import { ${name} } from "${target}"; export { ${name} };`;
      });
    const destination = join(output, label, relative(directory, file));
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, source);
  }
}
writeFileSync(join(output, "package.json"), '{"type":"module"}');
const options = {
  strict: true,
  skipLibCheck: false,
  noEmit: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  baseUrl: root,
  paths: { "@duraxis/storage": ["packages/storage/dist/index.d.ts"] },
};
const entry = join(output, "check.ts");
let source =
  'import * as baseline from "./baseline/index.js";\nimport * as current from "./current/index.js";\nconst compatible: typeof baseline = current; void compatible;\n';
writeFileSync(entry, source);
const program = ts.createProgram([entry], options),
  checker = program.getTypeChecker();
const exportsOf = (file) =>
  checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)));
const before = exportsOf(join(output, "baseline/index.d.ts"));
const after = exportsOf(join(output, "current/index.d.ts"));
assert.deepEqual(
  after.map((s) => s.name).sort(),
  before.map((s) => s.name).sort(),
  "Public declaration exports changed",
);
for (const symbol of before) {
  const actual = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  if (!(actual.flags & ts.SymbolFlags.Type) || actual.flags & ts.SymbolFlags.Class) continue;
  const count = actual.declarations?.find((d) => d.typeParameters)?.typeParameters.length ?? 0;
  const parameters = count ? "<" + Array(count).fill("any").join(",") + ">" : "";
  source += `declare let old_${symbol.name}: baseline.${symbol.name}${parameters}; declare let new_${symbol.name}: current.${symbol.name}${parameters}; old_${symbol.name} = new_${symbol.name}; new_${symbol.name} = old_${symbol.name};\n`;
}
writeFileSync(entry, source);
const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([entry], options));
if (diagnostics.length)
  throw Error(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: (x) => x,
      getNewLine: () => "\n",
    }),
  );
console.log(
  `PASS ${before.length} public declaration exports, constructors, members and indirect types; runtime exports unchanged`,
);
