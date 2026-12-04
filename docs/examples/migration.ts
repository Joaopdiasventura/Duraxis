import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createDatabase, defineDuraxisConfig } from "@duraxis/core";
import { createSnapshot, checksum, defineMigration, MigrationRunner } from "@duraxis/migrations";
import { MemoryStorageDriver } from "@duraxis/storage-memory";

const database = await createDatabase(
  defineDuraxisConfig({ driver: () => new MemoryStorageDriver() }),
);
try {
  // Programmatic loaders hash the immutable executable module, including its callback.
  // The CLI supplies its normalized TS/JS identity for filesystem migration chains.
  const artifactText = await readFile(fileURLToPath(import.meta.url), "utf8");
  const definition = {
    name: "users",
    fields: { id: { type: "string" as const, primary: true } },
    indexes: [],
  };
  const migration = defineMigration({
    id: "20261203000000000_create_users",
    up(context) {
      context.schema.createCollection(definition);
    },
  });
  const runner = new MigrationRunner(database, [
    {
      migration,
      checksum: checksum(artifactText),
      snapshot: createSnapshot(migration.id, null, [definition]),
    },
  ]);
  await runner.up();
  await database.transaction((tx) => tx.insertDocument("users", { id: "user-1" }));
  assert.ok(await database.getDocument("users", "user-1"));
  console.log("Migration example passed");
} finally {
  await database.close();
}
