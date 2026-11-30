import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { DuraxisDatabase, TransactionConcurrency } from "@duraxis/core";
import { AsyncDiskStorageDriver } from "../index.js";
it("persists atomic indexed mutation batches and pessimistic deletes across reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "duraxis-mutations-"));
  let db: DuraxisDatabase | undefined;
  try {
    db = new DuraxisDatabase({ storage: await AsyncDiskStorageDriver.open({ directory }) });
    await db.defineCollection({
      name: "items",
      fields: {
        id: { type: "number", primary: true },
        tenant: { type: "string" },
        value: { type: "number" },
      },
      indexes: [{ name: "tenant", field: "tenant", unique: false }],
    });
    await db.transaction(async (tx) => {
      for (let id = 0; id < 6; id++)
        await tx.insertDocument("items", { id, tenant: id % 2 ? "a" : "b", value: 0 });
    });
    expect(
      await db.transaction((tx) =>
        tx.updateMany(
          "items",
          { type: "comparison", field: "tenant", operator: "eq", value: "a" },
          { value: 10 },
        ),
      ),
    ).toMatchObject({ modifiedCount: 3 });
    expect(
      await db.transaction((tx) => tx.deleteByIds("items", [0, 2]), {
        concurrency: TransactionConcurrency.PESSIMISTIC_WRITE,
      }),
    ).toMatchObject({ deletedCount: 2 });
    await db.close({ closeStorage: true });
    db = new DuraxisDatabase({ storage: await AsyncDiskStorageDriver.open({ directory }) });
    expect((await db.getDocument("items", 1))?.value).toBe(10);
    expect(await db.getDocument("items", 0)).toBeNull();
    await db.verifyIntegrity();
  } finally {
    await db?.close({ closeStorage: true });
    await rm(directory, { recursive: true, force: true });
  }
});
