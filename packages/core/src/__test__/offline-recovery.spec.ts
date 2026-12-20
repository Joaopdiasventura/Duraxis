import { randomUUID } from "node:crypto";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { expect, it, vi } from "vitest";
import { DuraxisDatabase, verifyOfflineRecovery } from "../index.js";
import { decodeControlHead, encodeControlHead } from "../__test__/physical-fixtures.js";
import { StorageKeyManager } from "../security/storage-key-manager.js";
import { BPlusTree } from "../indexes/bptree/bptree.js";
import { BPlusTreeNodeStore } from "../indexes/bptree/bptree-node-store.js";
import { BPlusTreeNodeCache } from "../indexes/bptree/bptree-node-cache.js";
import { BinaryCodec } from "../physical/codecs/binary/binary-codec.js";
import { createPhysicalStorage } from "../physical/composition/physical-storage-factory.js";

it.each(["json", "segmented"] as const)(
  "verifies every namespace and transaction evidence without mutating %s data",
  async (recordFormat) => {
    const storage = new MemoryStorageDriver();
    for (const namespace of ["first", "second"]) {
      const db = new DuraxisDatabase({ storage, namespace, recordFormat });
      await db.defineCollection({
        name: "records",
        fields: {
          id: { type: "number", primary: true, generated: "increment" },
          value: { type: "number" },
        },
        indexes: [{ name: "by_value", field: "value", unique: false }],
      });
      await db.transaction((tx) => tx.insertDocument("records", { value: 17 }));
      await db.close();
    }
    const put = vi.spyOn(storage, "put");
    const remove = vi.spyOn(storage, "delete");
    await verifyOfflineRecovery(storage);
    expect(put).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  },
);

it.each(["missing-outcomes", "invalid-outcomes", "transaction-lock"] as const)(
  "fails closed on %s without attempting repair",
  async (mode) => {
    const storage = new MemoryStorageDriver();
    const db = new DuraxisDatabase({ storage });
    await db.transaction((tx) => tx.put("retained", new Uint8Array([1])));
    await db.close();
    const keys = new StorageKeyManager();
    const stored = (await storage.get(keys.manifestKey))!;
    const head = decodeControlHead(stored.data, keys);
    if (mode === "missing-outcomes") {
      await storage.put(keys.manifestKey, encodeControlHead({ ...head, outcomeRoot: null }, keys), {
        condition: { type: "if-version", version: stored.version },
      });
    } else {
      const cache = new BPlusTreeNodeCache(new BPlusTreeNodeStore(storage, keys), 64, 1024 * 1024);
      const root = await new BPlusTree(cache).batch(null, [
        {
          type: "put",
          key: new TextEncoder().encode(randomUUID()),
          value: new TextEncoder().encode("invalid evidence"),
        },
      ]);
      cache.dispose();
      await storage.put(
        keys.manifestKey,
        encodeControlHead(
          {
            ...head,
            ...(mode === "invalid-outcomes" ? { outcomeRoot: root } : { lockRoot: root }),
          },
          keys,
        ),
        { condition: { type: "if-version", version: stored.version } },
      );
    }
    const put = vi.spyOn(storage, "put");
    await expect(verifyOfflineRecovery(storage)).rejects.toThrow();
    expect(put).not.toHaveBeenCalled();
  },
);

it("rejects an incompatible composition before offline recovery decodes its manifest", async () => {
  const storage = new MemoryStorageDriver(),
    adaptive = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: BinaryCodec,
    });
  await adaptive.defineCollection({
    name: "records",
    fields: { id: { type: "number", primary: true } },
    indexes: [],
  });
  await adaptive.close();
  const writes = storage.getMetrics().writes;
  await expect(verifyOfflineRecovery(storage)).rejects.toThrow(/composition|identity/i);
  expect(storage.getMetrics().writes).toBe(writes);
});

it("keeps marker-only offline verification read-only while normal open resumes initialization", async () => {
  const storage = new MemoryStorageDriver(),
    namespace = "marker_only",
    options = { namespace },
    physical = createPhysicalStorage({ ...options, storage });
  if (!physical.physical.admit) throw new Error("Missing physical admission operation");
  await physical.physical.admit();
  const before = await storage.list(`${namespace}/`),
    beforeObjects = new Map(
      await Promise.all(
        before.map(async ({ key }) => {
          const value = await storage.get(key);
          if (!value) throw new Error(`Missing marker-only object ${key}`);
          return [key, { version: value.version, data: Uint8Array.from(value.data) }] as const;
        }),
      ),
    );
  await expect(verifyOfflineRecovery(storage, options)).rejects.toThrow(/read-only.*initialize/i);
  expect(await storage.list(`${namespace}/`)).toEqual(before);
  for (const [key, original] of beforeObjects) {
    const current = await storage.get(key);
    expect(current?.version).toBe(original.version);
    expect(current?.data).toEqual(original.data);
  }

  const database = new DuraxisDatabase({ storage, ...options });
  try {
    await database.defineCollection({
      name: "resumed",
      fields: { id: { type: "number", primary: true } },
      indexes: [],
    });
    expect(await storage.get(`${namespace}/manifest`)).not.toBeNull();
  } finally {
    await database.close();
  }
});
