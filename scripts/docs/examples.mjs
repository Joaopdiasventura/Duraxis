import { exampleFingerprints, exampleNames, readmeFiles } from "./example-sources.mjs";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  symlink,
  rm,
  copyFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
const root = process.cwd(),
  temp = await mkdtemp(join(tmpdir(), "duraxis-doc-examples-"));
const execute = (args, cwd = temp) => {
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw Error(`Example validation failed: ${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
};
try {
  await mkdir(join(temp, "node_modules/@duraxis"), { recursive: true });
  for (const name of await readdir(join(root, "packages")))
    if (name !== "storage-testkit")
      await symlink(
        join(root, "packages", name),
        join(temp, "node_modules/@duraxis", name),
        process.platform === "win32" ? "junction" : "dir",
      );
  await mkdir(join(temp, "node_modules/@nestjs"), { recursive: true });
  for (const name of ["common", "core"])
    await symlink(
      join(root, "packages/nestjs/node_modules/@nestjs", name),
      join(temp, "node_modules/@nestjs", name),
      process.platform === "win32" ? "junction" : "dir",
    );
  for (const name of ["reflect-metadata", "rxjs"])
    await symlink(
      join(root, "packages/nestjs/node_modules", name),
      join(temp, "node_modules", name),
      process.platform === "win32" ? "junction" : "dir",
    );
  await writeFile(
    join(temp, "package.json"),
    JSON.stringify({ name: "duraxis-documentation-validation", private: true, type: "module" }),
  );
  await mkdir(join(temp, "src"));
  const names = exampleNames;
  for (const name of names)
    await copyFile(join(root, `docs/examples/${name}.ts`), join(temp, `src/${name}.ts`));
  // Root and changed package quick-start blocks with imports are independently typechecked.
  let blocks = 0;
  for (const file of readmeFiles) {
    const text = await readFile(join(root, file), "utf8");
    for (const match of text.matchAll(/^```(?:ts|typescript)\s*\n([\s\S]*?)^```/gm)) {
      if (!/^import /m.test(match[1])) continue;
      await writeFile(join(temp, `src/readme-${blocks++}.ts`), match[1]);
    }
  }
  await writeFile(
    join(temp, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        skipLibCheck: true,
        outDir: "dist",
        rootDir: "src",
        types: ["node"],
        typeRoots: [join(root, "node_modules/@types")],
      },
      include: ["src/**/*.ts"],
    }),
  );
  execute([join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"]);
  for (const name of names) console.log(execute([`dist/${name}.js`]).trim());
  // This plan runs offline, writes no application files and invokes no installer.
  const cli = join(root, "packages/cli/dist/bin.js");
  const help = execute([cli, "help", "init"]);
  if (!help.includes("--driver")) throw Error("Initializer help does not match documented flags");
  const plan = execute([
    cli,
    "init",
    "--framework",
    "standalone",
    "--driver",
    "memory",
    "--no-orm",
    "--no-migrations",
    "--no-install",
    "--dry-run",
    "--yes",
    "--json",
  ]);
  JSON.parse(plan);
  console.log(
    `Typechecked six executable examples and ${blocks} README blocks; all six ran successfully. CLI help/offline init passed. No cloud access or package installation.`,
  );
  if (process.argv.includes("--record"))
    await writeFile(
      join(root, "website-context/example-validation.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          compiler: JSON.parse(
            await readFile(join(root, "node_modules/typescript/package.json"), "utf8"),
          ).version,
          sourceFingerprints: exampleFingerprints(root),
          checks: [
            "strict TypeScript compilation",
            "six local executable examples",
            "CLI help and offline initialization",
          ],
        },
        null,
        2,
      ) + "\n",
    );
} finally {
  await rm(temp, { recursive: true, force: true });
}
