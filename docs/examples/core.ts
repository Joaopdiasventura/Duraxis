import assert from "node:assert/strict";
import { createDatabase, defineDuraxisConfig, TransactionConcurrency } from "@duraxis/core";
import { MemoryStorageDriver } from "@duraxis/storage-memory";

const config = defineDuraxisConfig({ driver: () => new MemoryStorageDriver() });
const database = await createDatabase(config);
try {
  await database.defineCollection({
    name: "projects",
    fields: {
      id: { type: "string", primary: true },
      available: { type: "number", required: true, integer: true, min: 0 },
    },
    indexes: [],
  });
  await database.transaction(async (tx) => {
    await tx.insertDocument("projects", { id: "project-1", available: 3 });
  });
  await database.transaction(
    async (tx) => {
      const project = await tx.getDocument("projects", "project-1");
      if (!project || typeof project.available !== "number" || project.available < 1)
        throw new Error("No capacity available");
      await tx.updateDocument("projects", "project-1", { available: project.available - 1 });
    },
    { concurrency: TransactionConcurrency.PESSIMISTIC_WRITE },
  );
  assert.equal((await database.getDocument("projects", "project-1"))?.available, 2);
  const counts = await database.aggregateAll({
    collection: "projects",
    relational: { select: [{ type: "aggregate", function: "count", field: "*", alias: "count" }] },
  });
  assert.equal(counts[0]?.count, 1);
  console.log("Core example passed");
} finally {
  await database.close();
}
