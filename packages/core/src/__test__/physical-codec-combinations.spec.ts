import { expect, it, vi } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { DuraxisDatabase } from "../database/duraxis-database.js";
import { JSONCodec } from "../physical/codecs/json/json-codec.js";
import { SegmentedCodec } from "../physical/codecs/segmented/segmented-codec.js";
import { BinaryCodec } from "../physical/codecs/binary/binary-codec.js";
import { createPhysicalStorage } from "../physical/composition/physical-storage-factory.js";
import type { PhysicalCodec } from "../physical/contracts/physical-codec.js";
import { compileLayout } from "../physical/codecs/binary/layout-format.js";
import { encodePagePolicy } from "../physical/codecs/binary/policy-format.js";
import { STORAGE_COST_PROFILES } from "../query/planner/optimizer-options.js";
import { DEFAULT_RESOURCE_LIMITS } from "../resources/resource-manager.js";
import { ResourceScope } from "../resources/resource-manager.js";
import { sha256 } from "../integrity/integrity.js";
import { definePhysicalCodecDriverSuite } from "./physical-codec-driver-conformance.js";
import type { Snapshot } from "../commit/metadata-models.js";

definePhysicalCodecDriverSuite("Memory", () => new MemoryStorageDriver());

it("instantiates an injected codec class once per physical storage and invokes its record codec", () => {
  let instances = 0,
    encodes = 0;
  class InstrumentedCodec extends JSONCodec {
    public override readonly records: PhysicalCodec["records"];
    public constructor() {
      super();
      instances++;
      const records = new JSONCodec().records;
      this.records = Object.freeze({
        ...records,
        encode: (...args: Parameters<typeof records.encode>) => {
          encodes++;
          return records.encode(...args);
        },
      }) as PhysicalCodec["records"];
    }
  }
  const physical = createPhysicalStorage({}, InstrumentedCodec).physical;
  const schema = { name: "items", fields: {}, indexes: [] };
  physical.records.prepareDocument({ value: "called" }, schema, undefined, {
    maxDocumentBytes: 1024,
    maxTransactionWorkingBytes: 4096,
    maxDocumentDepth: 16,
  } as never);
  expect(instances).toBe(1);
  expect(encodes).toBe(1);
  expect(physical.codec).toBeDefined();
  expect(physical.indexes.pages).toBe(physical.codec.pages);
});

it("advertises record operations for the actual representation", () => {
  const json = new JSONCodec(),
    segmented = new SegmentedCodec(),
    binary = new BinaryCodec(),
    schema = {
      name: "items",
      fields: { id: { type: "number" as const }, label: { type: "string" as const } },
      indexes: [],
    },
    layout = compileLayout(schema);

  expect(json.records.capabilities().fieldDecode.kind).toBe("whole-record-projection");
  expect(json.records.capabilities().fieldRead.kind).toBe("whole-record");
  expect(segmented.records.capabilities().fieldRead.kind).toBe("whole-record");
  const segmentedRecord = segmented.records.encodeDetailed({ id: "1", label: "item" });
  expect(segmented.records.capabilities(segmentedRecord.representation).fieldRead.kind).toBe(
    "storage-ranges",
  );
  expect(binary.records.capabilities().fieldRead.kind).toBe("whole-record");
  const encoded = binary.records.encodeDetailed({ id: 1, label: "item" }, undefined, layout);
  expect(binary.records.capabilities(encoded.representation, layout).fieldRead.kind).toBe(
    "storage-ranges",
  );
  const compactLayout = compileLayout(schema, undefined, "compact"),
    compact = binary.records.encodeDetailed({ id: 1, label: "item" }, undefined, compactLayout);
  expect(binary.records.capabilities(compact.representation, compactLayout).fieldRead.kind).toBe(
    "whole-record",
  );
});

it("measures finalized Segmented bytes and enforces persisted read bounds", async () => {
  const codec = new SegmentedCodec(),
    document = { id: "1", value: "x".repeat(256) },
    encoded = codec.records.encodeDetailed(document);
  expect(encoded.preparedSize).toBe(encoded.bytes.byteLength);
  expect(encoded.serializedSize).toBe(encoded.persistedBytes.byteLength);
  expect(codec.records.serializedSize(document)).toBe(encoded.serializedSize);
  expect(encoded.serializedSize).toBeGreaterThan(encoded.preparedSize);

  const physical = createPhysicalStorage({}, SegmentedCodec).physical,
    schema = {
      name: "bounded",
      fields: {
        id: { type: "string" as const, primary: true },
        value: { type: "string" as const },
      },
      indexes: [],
    },
    limits = {
      ...DEFAULT_RESOURCE_LIMITS,
      maxDocumentBytes: 1024,
      maxStorageReadBytes: encoded.serializedSize - 1,
    };
  await expect(
    physical.records.prepareDocument(document, schema, undefined, limits),
  ).rejects.toThrow(/storageReadBytes/);
});

it("round-trips reference descriptors and pins the Binary v1 reference payload bytes", () => {
  const objectId = Uint8Array.from(Buffer.from("00000000000040008000000000000001", "hex")),
    recordDigest = "11".repeat(32),
    layoutIdentity = "22".repeat(32),
    metadataDigest = "33".repeat(32),
    pageDigest = "44".repeat(32),
    policy = {
      maxKeys: 4096,
      maxNodeBytes: 65536,
      leafBytes: 16384,
      internalBytes: 16384,
      targetOccupancy: 0.75,
    } as const,
    commit = {
      transactionId: "00000000-0000-4000-8000-000000000001",
      integrity: { algorithm: "sha-256" as const, digest: recordDigest },
    };

  for (const Codec of [JSONCodec, SegmentedCodec, BinaryCodec] as const) {
    const references = new Codec().references,
      object = {
        objectId,
        serializedSize: 1024,
        integrity: { algorithm: "sha-256" as const, digest: recordDigest },
        representation: {
          kind: "layout-bound" as const,
          layoutIdentity,
          metadataBytes: 52,
          metadataDigest,
        },
      },
      indexNode = {
        objectId,
        integrity: { algorithm: "sha-256" as const, digest: pageDigest },
        pagePolicy: policy,
      };
    expect(references.decodeObjectDescriptor(references.encodeObjectDescriptor(object))).toEqual(
      object,
    );
    expect(
      references.decodeIndexNodeDescriptor(references.encodeIndexNodeDescriptor(indexNode)),
    ).toEqual(indexNode);
    expect(references.decodeCommitDescriptor(references.encodeCommitDescriptor(commit))).toEqual(
      commit,
    );
  }

  const binary = new BinaryCodec().references,
    recordReference = binary.encodeObjectDescriptor({
      objectId,
      serializedSize: 0x123456,
      integrity: { algorithm: "sha-256", digest: recordDigest },
      representation: { kind: "layout-bound", layoutIdentity, metadataBytes: 52, metadataDigest },
    }),
    recordSize = Buffer.alloc(4),
    metadataSize = Buffer.alloc(4);
  recordSize.writeUInt32LE(0x123456);
  metadataSize.writeUInt32LE(52);
  expect(Buffer.from(recordReference)).toEqual(
    Buffer.concat([
      Buffer.of(2),
      objectId,
      Buffer.from(recordDigest, "hex"),
      Buffer.from(layoutIdentity, "hex"),
      recordSize,
      metadataSize,
      Buffer.from(metadataDigest, "hex"),
    ]),
  );
  expect(
    Buffer.from(
      binary.encodeIndexNodeDescriptor({
        objectId,
        integrity: { algorithm: "sha-256", digest: pageDigest },
        pagePolicy: policy,
      }),
    ),
  ).toEqual(
    Buffer.concat([
      objectId,
      Buffer.from(pageDigest, "hex"),
      Buffer.from(encodePagePolicy(policy)),
    ]),
  );
  expect(Buffer.from(binary.encodeCommitDescriptor(commit))).toEqual(
    Buffer.concat([objectId, Buffer.from(recordDigest, "hex")]),
  );
});

it("retains the injected page codec through APSE root, index and policy strategies", () => {
  class InstrumentedBinaryCodec extends BinaryCodec {}
  const physical = createPhysicalStorage(
    {
      storage: new MemoryStorageDriver(),
      physicalStorage: { strategy: "adaptive" as const },
    },
    InstrumentedBinaryCodec,
  ).physical;
  const policy = physical.indexes.resolvePagePolicy();

  expect(physical.indexes.pages).toBe(physical.codec.pages);
  expect(physical.indexes.forRoot?.(null).pages).toBe(physical.codec.pages);
  expect(physical.indexes.forIndex?.("value").pages).toBe(physical.codec.pages);
  expect(physical.indexes.withPolicy?.(policy).pages).toBe(physical.codec.pages);
});

it("selects built-in codecs by public identifier and keeps runtimes independent", async () => {
  const jsonStorage = new MemoryStorageDriver(),
    binaryStorage = new MemoryStorageDriver(),
    json = new DuraxisDatabase({ storage: jsonStorage, physicalCodec: "json" }),
    binary = new DuraxisDatabase({ storage: binaryStorage, physicalCodec: BinaryCodec });
  try {
    const schema = {
      name: "items",
      fields: { id: { type: "number" as const, primary: true } },
      indexes: [],
    };
    await json.defineCollection(schema);
    await binary.defineCollection(schema);
    await json.transaction((tx) => tx.insertDocument("items", { id: 1, value: "json" }));
    await binary.transaction((tx) => tx.insertDocument("items", { id: 1, value: "binary" }));
    expect((await json.queryAll({ collection: "items" })).map((row) => row.document)).toEqual([
      { value: "json" },
    ]);
    expect((await binary.queryAll({ collection: "items" })).map((row) => row.document)).toEqual([
      { value: "binary" },
    ]);
  } finally {
    await Promise.all([json.close(), binary.close()]);
  }
});

it("rejects explicit codec and legacy recordFormat selections before any storage write", () => {
  const storage = new MemoryStorageDriver();
  expect(
    () =>
      new DuraxisDatabase({
        storage,
        recordFormat: "json",
        physicalCodec: "json",
      }),
  ).toThrow(/cannot be configured together/);
  expect(storage.getMetrics().writes).toBe(0);
});

it("rejects the former CPSE Binary DBO1 composition before mutating it", async () => {
  const storage = new MemoryStorageDriver(),
    binary = new BinaryCodec(),
    oldManifest = binary.metadata.manifests.encode(
      {
        format: 1,
        transactionId: "",
        commitHead: null,
        primaryRoot: null,
        indexRoots: new Map(),
        catalog: new Map(),
      },
      { scope: "global" },
    );
  expect(() => binary.records.decode(new TextEncoder().encode("DBO1"))).toThrow(
    /legacy experimental DBO1.*unsupported/i,
  );
  await storage.put("__duraxis/v1/manifest", oldManifest, { condition: { type: "if-absent" } });
  const writes = storage.getMetrics().writes,
    database = new DuraxisDatabase({ storage, physicalCodec: BinaryCodec });
  try {
    await expect(database.getCollectionDefinitions()).rejects.toThrow(/codec identity is missing/i);
    expect(storage.getMetrics().writes).toBe(writes);
  } finally {
    await database.close();
  }
});

it("binds layout-backed APSE compositions to the persisted codec identity", async () => {
  class LayoutCodec extends BinaryCodec {
    public override readonly id = "test-layout-codec-v1";
    public override readonly formatIdentity = "test-layout-codec-v1";
  }
  const storage = new MemoryStorageDriver(),
    database = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: LayoutCodec,
    });
  await database.defineCollection({
    name: "identity",
    fields: { id: { type: "number", primary: true } },
    indexes: [],
  });
  await database.close();

  const writes = storage.getMetrics().writes,
    incompatible = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: BinaryCodec,
    });
  try {
    await expect(incompatible.getCollectionDefinitions()).rejects.toThrow(/codec identity/i);
    expect(storage.getMetrics().writes).toBe(writes);
  } finally {
    await incompatible.close();
  }
});

it("rejects corrupted APSE codec identity before storage mutation", async () => {
  const storage = new MemoryStorageDriver(),
    database = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: BinaryCodec,
    });
  await database.defineCollection({
    name: "identity",
    fields: { id: { type: "number", primary: true } },
    indexes: [],
  });
  await database.close();

  const manifestKey = "__duraxis/v1/manifest",
    originalGet = storage.get.bind(storage),
    original = await originalGet(manifestKey);
  if (!original) throw new Error("Missing APSE control head fixture");

  const binary = new BinaryCodec(),
    head = binary.metadata.controlHeads.decode(original.data, {
      scope: "namespace",
      namespace: "__duraxis/v1",
    });
  const persistedManifest = head.manifest;
  if (!persistedManifest || typeof persistedManifest !== "object")
    throw new Error("Invalid APSE manifest fixture");

  const corrupt = binary.metadata.controlHeads.encode(
    { ...head, manifest: { ...persistedManifest, codecIdentity: "corrupted-v1" } },
    { scope: "namespace", namespace: "__duraxis/v1" },
  );
  storage.get = async (key, options) => {
    const value = await originalGet(key, options);
    return key === manifestKey && value ? { ...value, data: corrupt } : value;
  };

  const writes = storage.getMetrics().writes,
    reopened = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: BinaryCodec,
    });
  try {
    await expect(reopened.getCollectionDefinitions()).rejects.toThrow(/codec identity/i);
    expect(storage.getMetrics().writes).toBe(writes);
  } finally {
    storage.get = originalGet;
    await reopened.close();
  }
});

it("reopens legacy APSE Binary manifests without a codec identity marker", async () => {
  const storage = new MemoryStorageDriver(),
    database = new DuraxisDatabase({
      storage,
      physicalStorage: { strategy: "adaptive" },
      physicalCodec: BinaryCodec,
    });
  await database.defineCollection({
    name: "legacy_identity",
    fields: { id: { type: "number", primary: true } },
    indexes: [],
  });
  await database.transaction((transaction) =>
    transaction.insertDocument("legacy_identity", { id: 1 }),
  );
  await database.close();

  const manifestKey = "__duraxis/v1/manifest",
    originalGet = storage.get.bind(storage),
    original = await originalGet(manifestKey);
  if (!original) throw new Error("Missing APSE control head fixture");
  const binary = new BinaryCodec(),
    head = binary.metadata.controlHeads.decode(original.data, {
      scope: "namespace",
      namespace: "__duraxis/v1",
    });
  const manifest = head.manifest;
  if (!manifest || typeof manifest !== "object") throw new Error("Invalid APSE manifest fixture");
  const { codecIdentity: _ignored, ...legacyManifest } = manifest,
    legacyBytes = binary.metadata.controlHeads.encode(
      { ...head, manifest: legacyManifest },
      { scope: "namespace", namespace: "__duraxis/v1" },
    );
  storage.get = async (key, options) => {
    const value = await originalGet(key, options);
    return key === manifestKey && value ? { ...value, data: legacyBytes } : value;
  };

  const reopened = new DuraxisDatabase({
    storage,
    physicalStorage: { strategy: "adaptive" },
    physicalCodec: BinaryCodec,
  });
  try {
    expect(await reopened.getDocument("legacy_identity", 1)).toEqual({});
  } finally {
    storage.get = originalGet;
    await reopened.close();
  }
});

it.for(["classic", "adaptive"] as const)(
  "preserves and compares physical codec identity in %s transaction snapshots and rebases",
  async (strategy) => {
    const storage = new MemoryStorageDriver(),
      database = new DuraxisDatabase({
        storage,
        physicalStorage: { strategy },
        physicalCodec: BinaryCodec,
      });
    try {
      await database.defineCollection({
        name: "snapshot_identity",
        fields: { id: { type: "number", primary: true } },
        indexes: [],
      });
      let snapshot: Snapshot;
      const captured = new Error("capture prepared snapshot");
      await expect(
        database.transaction(async (transaction) => {
          snapshot = transaction.prepareForCommit().snapshot;
          expect(snapshot.manifest.physicalCodecIdentity).toBe("binary-v1");
          throw captured;
        }),
      ).rejects.toBe(captured);
      await database.transaction(async (transaction) => {
        await expect(
          transaction.validateRebase(
            {
              ...snapshot!,
              storageVersion: "same-generation-different-publication",
              manifest: { ...snapshot!.manifest, physicalCodecIdentity: "other-format-v1" },
            },
            false,
          ),
        ).rejects.toThrow("Data generation reused with inconsistent snapshot");
      });
    } finally {
      await database.close();
    }
  },
);

it("accepts a custom codec class directly through public database options", async () => {
  class CustomCodec extends JSONCodec {
    public override readonly id: string = "custom-json-v1";
  }
  const storage = new MemoryStorageDriver(),
    database = new DuraxisDatabase({ storage, physicalCodec: CustomCodec });
  try {
    await database.defineCollection({
      name: "custom",
      fields: { id: { type: "number", primary: true } },
      indexes: [],
    });
    await database.transaction((tx) => tx.insertDocument("custom", { id: 1, value: "works" }));
    expect(await database.getDocument("custom", 1)).toEqual({ value: "works" });
  } finally {
    await database.close();
  }
});

it("uses authenticated storage ranges for SegmentedCodec with CPSE and APSE", async () => {
  for (const strategy of ["classic", "adaptive"] as const) {
    const storage = new MemoryStorageDriver(),
      db = new DuraxisDatabase({
        storage,
        physicalCodec: SegmentedCodec,
        optimizer: {
          strategy: "cost-based",
          statistics: { autoAnalyze: false, persist: false },
          storageProfile: {
            ...STORAGE_COST_PROFILES.memory,
            requestCost: 0,
            randomReadCost: 0,
            readByteCost: 1,
            cpuUnitCost: 0,
          },
        },
        ...(strategy === "adaptive" ? { physicalStorage: { strategy: "adaptive" as const } } : {}),
      });
    try {
      await db.defineCollection({
        name: "range_items",
        fields: {
          id: { type: "number", primary: true },
          small: { type: "string" },
          large: { type: "string" },
        },
        indexes: [],
      });
      await db.transaction((tx) =>
        tx.insertDocument("range_items", {
          id: 1,
          small: "selected",
          large: "x".repeat(200_000),
        }),
      );
      const native = storage.getRange!.bind(storage),
        rangeRead = vi.fn(native);
      storage.getRange = rangeRead;
      expect(
        await db.queryAll({
          collection: "range_items",
          where: { type: "comparison", field: "$id", operator: "eq", value: 1 },
          projection: ["small"],
        }),
      ).toEqual([{ id: 1, document: { small: "selected" } }]);
      expect(rangeRead).toHaveBeenCalled();
    } finally {
      await db.close();
    }
  }
});

it("preserves prepared and persisted descriptors through both engines and skips opaque finalization", async () => {
  let finalizations = 0,
    preparations = 0;
  class FramedJsonCodec extends JSONCodec {
    public override readonly id = "framed-json-test-v1";
    public override readonly records: PhysicalCodec["records"];
    public constructor() {
      super();
      const base = new JSONCodec().records;
      this.records = Object.freeze({
        ...base,
        encodeDetailed(...args: Parameters<typeof base.encodeDetailed>) {
          preparations++;
          const prepared = base.encodeDetailed(...args),
            persistedBytes = Uint8Array.from([...prepared.bytes, 0x20]);
          return {
            ...prepared,
            persistedBytes,
            serializedSize: persistedBytes.byteLength,
            integrity: { algorithm: "sha-256" as const, digest: sha256(persistedBytes) },
          };
        },
        finalize() {
          finalizations++;
          throw new Error("descriptor-backed writes must use the finalized representation");
        },
      });
    }
  }

  const schema = {
    name: "lifecycle_items",
    fields: { id: { type: "number" as const, primary: true }, value: { type: "string" as const } },
    indexes: [],
  };
  for (const strategy of ["classic", "adaptive"] as const) {
    for (const Codec of [JSONCodec, SegmentedCodec, BinaryCodec] as const) {
      const storage = new MemoryStorageDriver(),
        physical = createPhysicalStorage(
          { physicalStorage: { strategy }, storage },
          new ResourceScope({ workingBytes: 512 * 1024 * 1024 }),
          Codec,
        ).physical,
        prepared = await physical.records.prepareDocument(
          { id: 1, value: `${strategy}-${Codec.name}` },
          schema,
          undefined,
          DEFAULT_RESOURCE_LIMITS,
        ),
        copied = physical.records.copyBytes(prepared),
        write = physical.records.planWrite(copied, true),
        persisted = write.encode(),
        reference = write.reference(persisted);

      await physical.records.verifyReference(reference, persisted, {
        storage,
      });
      expect(physical.records.decode(persisted)).toEqual({
        id: 1,
        value: `${strategy}-${Codec.name}`,
      });

      const opaque = Uint8Array.of(0x01, 0x02, 0x03),
        opaqueWrite = physical.records.planWrite(opaque, false);
      expect(opaqueWrite.encode()).toEqual(opaque);
    }
  }

  for (const strategy of ["classic", "adaptive"] as const) {
    const storage = new MemoryStorageDriver(),
      physical = createPhysicalStorage(
        { physicalStorage: { strategy }, storage },
        new ResourceScope({ workingBytes: 512 * 1024 * 1024 }),
        FramedJsonCodec,
      ).physical,
      prepared = await physical.records.prepareDocument(
        { id: 2, value: "distinct persisted representation" },
        schema,
        undefined,
        DEFAULT_RESOURCE_LIMITS,
      ),
      copied = physical.records.copyBytes(prepared),
      write = physical.records.planWrite(copied, true),
      persisted = write.encode(),
      reference = write.reference(persisted);

    expect(persisted).not.toEqual(prepared);
    await physical.records.verifyReference(reference, persisted, { storage });
    expect(physical.records.decode(persisted)).toEqual({
      id: 2,
      value: "distinct persisted representation",
    });
    const opaque = Uint8Array.of(0x04, 0x05),
      opaqueWrite = physical.records.planWrite(opaque, false);
    expect(opaqueWrite.encode()).toEqual(opaque);
  }
  expect(preparations).toBe(2);
  expect(finalizations).toBe(0);
});

it("uses a custom codec's serialized-field decode operation after one full verified read", async () => {
  let fieldDecodes = 0;
  class SelectiveJsonCodec extends JSONCodec {
    public override readonly id: string = "custom-selective-json-v1";
    public override readonly records = Object.freeze({
      ...new JSONCodec().records,
      capabilities(
        representation?: Parameters<PhysicalCodec["records"]["capabilities"]>[0],
        layout?: unknown,
      ) {
        return {
          ...new JSONCodec().records.capabilities(representation, layout),
          fieldDecode: { kind: "serialized-field-selective" as const, layoutRequired: false },
        };
      },
      decodeFields(
        bytes: Uint8Array,
        fields: readonly string[],
        schema?: Parameters<PhysicalCodec["records"]["decodeFields"]>[2],
        layout?: unknown,
      ) {
        fieldDecodes++;
        const value = new JSONCodec().records.decode(bytes, schema, layout);
        return new Map(
          fields
            .filter((field) => Object.hasOwn(value, field))
            .map((field) => [field, value[field]]),
        );
      },
    });
  }
  const storage = new MemoryStorageDriver(),
    db = new DuraxisDatabase({
      storage,
      physicalCodec: SelectiveJsonCodec,
      optimizer: { strategy: "cost-based", statistics: { autoAnalyze: false, persist: false } },
    });
  try {
    await db.defineCollection({
      name: "selective_items",
      fields: {
        id: { type: "number", primary: true },
        keep: { type: "string" },
        drop: { type: "string" },
      },
      indexes: [],
    });
    await db.transaction((tx) =>
      tx.insertDocument("selective_items", { id: 1, keep: "yes", drop: "x".repeat(100_000) }),
    );
    expect(
      await db.queryAll({
        collection: "selective_items",
        where: { type: "comparison", field: "$id", operator: "eq", value: 1 },
        projection: ["keep"],
      }),
    ).toEqual([{ id: 1, document: { keep: "yes" } }]);
    expect(fieldDecodes).toBeGreaterThan(0);
  } finally {
    await db.close();
  }
});
