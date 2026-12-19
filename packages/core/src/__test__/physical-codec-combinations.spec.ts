import { expect, it } from "vitest";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { DuraxisDatabase } from "../database/duraxis-database.js";
import type { DuraxisDatabaseOptions } from "../database/duraxis-database.js";
import { JSONCodec } from "../physical/codecs/json/json-codec.js";
import { SegmentedCodec } from "../physical/codecs/segmented/segmented-codec.js";
import { BinaryCodec } from "../physical/codecs/binary/binary-codec.js";
import { createPhysicalStorage } from "../physical/composition/physical-storage-factory.js";
import type { PhysicalCodec } from "../physical/contracts/physical-codec.js";
import { compileLayout } from "../physical/codecs/binary/layout-format.js";
import { encodePagePolicy } from "../physical/codecs/binary/policy-format.js";

const codecs = [JSONCodec, SegmentedCodec, BinaryCodec] as const;

for (const strategy of ["classic", "adaptive"] as const)
  for (const Codec of codecs)
    it(`${strategy} engine composes with ${Codec.name} and reopens its records`, async () => {
      const storage = new MemoryStorageDriver();
      const options = {
        storage,
        physicalCodec: Codec,
        ...(strategy === "adaptive"
          ? { physicalStorage: { strategy: "adaptive" as const, indexes: { maxEntries: 3 } } }
          : {}),
      } as DuraxisDatabaseOptions;
      const db = new DuraxisDatabase(options);
      const schema = {
        name: "matrix",
        fields: {
          id: { type: "number" as const, primary: true },
          value: { type: "string" as const },
        },
        indexes: [{ name: "by_value", field: "value", unique: false }],
      };
      try {
        await db.defineCollection(schema);
        await db.transaction(async (tx) => {
          for (let id = 0; id < 40; id++)
            await tx.insertDocument("matrix", { id, value: id === 1 ? "héllo" : `value-${id}` });
        });
        expect(await db.getDocument("matrix", 1)).toEqual({ value: "héllo" });
        expect(await db.queryAll({ collection: "matrix" })).toHaveLength(40);
        await db.transaction((tx) => tx.updateDocument("matrix", 2, { value: "changed" }));
        await expect(
          db.transaction(async (tx) => {
            await tx.updateDocument("matrix", 2, { value: "rolled-back" });
            throw new Error("rollback");
          }),
        ).rejects.toThrow("rollback");
        expect(await db.getDocument("matrix", 2)).toEqual({ value: "changed" });
        await db.verifyIntegrity();
      } finally {
        await db.close();
      }
      const reopened = new DuraxisDatabase(options);
      try {
        expect(await reopened.getDocument("matrix", 1)).toEqual({ value: "héllo" });
        expect(await reopened.queryAll({ collection: "matrix" })).toHaveLength(40);
      } finally {
        await reopened.close();
      }
      if (strategy === "adaptive") {
        const Incompatible = Codec === JSONCodec ? SegmentedCodec : JSONCodec;
        const mismatched = new DuraxisDatabase({
          ...options,
          physicalCodec: Incompatible,
        } as DuraxisDatabaseOptions);
        try {
          await expect(mismatched.getDocument("matrix", 1)).rejects.toThrow(/codec|layout/i);
        } finally {
          await mismatched.close();
        }
      }
    });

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
  expect(segmented.records.capabilities().fieldRead.kind).toBe("storage-ranges");
  expect(binary.records.capabilities().fieldRead.kind).toBe("whole-record");
  expect(binary.records.capabilities(layout).fieldRead.kind).toBe("storage-ranges");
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

  for (const Codec of codecs) {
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
