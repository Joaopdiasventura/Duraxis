import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { MemoryStorageDriver } from "@duraxis/storage-memory";
import { emptyManifest } from "../commit/metadata-models.js";
import { JSONCodec } from "../physical/codecs/json/json-codec.js";
import { BinaryCodec } from "../physical/codecs/binary/binary-codec.js";
import type { MetadataCodec, MetadataFamily } from "../physical/contracts/physical-codec.js";
import { createPhysicalStorage } from "../physical/composition/physical-storage-factory.js";
import { createAdaptiveMetadata } from "../physical/strategies/adaptive/metadata.js";

it("delegates every CPSE metadata family to the injected metadata codec", () => {
  const counts = new Map<string, number>(),
    json = new JSONCodec(),
    wrapped: MetadataCodec = Object.freeze({
      maxBytes: json.metadata.maxBytes,
      encode(kind: MetadataFamily, value: unknown) {
        counts.set(`encode:${kind}`, (counts.get(`encode:${kind}`) ?? 0) + 1);
        return json.metadata.encode(kind, value);
      },
      decode(kind: MetadataFamily, bytes: Uint8Array) {
        counts.set(`decode:${kind}`, (counts.get(`decode:${kind}`) ?? 0) + 1);
        return json.metadata.decode(kind, bytes);
      },
      validate(kind: MetadataFamily, bytes: Uint8Array) {
        counts.set(`validate:${kind}`, (counts.get(`validate:${kind}`) ?? 0) + 1);
        return json.metadata.validate(kind, bytes);
      },
    }),
    physical = createPhysicalStorage(
      {},
      class extends JSONCodec {
        public override readonly metadata = wrapped;
      },
    ).physical,
    metadata = physical.metadata,
    refs = physical.references,
    manifest = emptyManifest(),
    manifestBytes = metadata.encodeManifest(manifest),
    head = metadata.decodeControlHead(manifestBytes),
    commitId = randomUUID(),
    commitBytes = metadata.encodeCommitRecord({
      format: 1,
      transactionId: commitId,
      previous: null,
    }),
    commitKey = refs.commitKey(commitId, commitBytes),
    ownerId = randomUUID(),
    lock = { ownerId, fencingToken: "1" },
    lease = {
      ...lock,
      priority: "1",
      expiresAt: 100,
      state: "active" as const,
      lockCount: 0,
    };

  metadata.decodeManifest(manifestBytes);
  metadata.manifestFromControlHead(head);
  metadata.encodeControlHead(head);
  metadata.decodeControlHead(metadata.encodeControlHead(head));
  metadata.encodeCommitRecord({ format: 1, transactionId: randomUUID(), previous: commitKey });
  metadata.decodeCommitRecord(commitBytes, commitKey);
  metadata.encodeStatistics([]);
  metadata.decodeStatistics(metadata.encodeStatistics([]), new Map());
  metadata.encodeOwnership(lock, false);
  metadata.decodeOwnership(metadata.encodeOwnership(lock, false), false);
  metadata.encodeOwnership(lease, true);
  metadata.decodeOwnership(metadata.encodeOwnership(lease, true), true);
  metadata.encodeOutcome(ownerId, "committed");
  metadata.decodeOutcome(metadata.encodeOutcome(ownerId, "committed"), ownerId);
  metadata.encodeIdempotency({});
  metadata.decodeIdempotency(metadata.encodeIdempotency({}));
  metadata.encodeSequences({ next: 1 });
  metadata.decodeSequences(metadata.encodeSequences({ next: 1 }));
  metadata.encodeMigration({ phase: "copy" });
  metadata.decodeMigration(metadata.encodeMigration({ phase: "copy" }));

  for (const family of [
    "manifest",
    "control-head",
    "commit",
    "statistics",
    "lock",
    "lease",
    "outcome",
    "idempotency",
    "sequences",
    "migration",
  ] satisfies readonly MetadataFamily[]) {
    expect(counts.get(`encode:${family}`)).toBeGreaterThan(0);
    expect(counts.get(`decode:${family}`)).toBeGreaterThan(0);
  }
});

it("delegates APSE index policy metadata through its injected metadata codec", () => {
  const calls: MetadataFamily[] = [],
    binary = new BinaryCodec(),
    metadataCodec: MetadataCodec = Object.freeze({
      maxBytes: binary.metadata.maxBytes,
      encode(kind: MetadataFamily, value: unknown) {
        calls.push(kind);
        return binary.metadata.encode(kind, value);
      },
      decode(kind: MetadataFamily, bytes: Uint8Array) {
        calls.push(kind);
        return binary.metadata.decode(kind, bytes);
      },
      validate(kind: MetadataFamily, bytes: Uint8Array) {
        calls.push(kind);
        return binary.metadata.validate(kind, bytes);
      },
    });
  const engine = createPhysicalStorage(
    {
      storage: new MemoryStorageDriver(),
      physicalStorage: { strategy: "adaptive" },
    },
    class extends BinaryCodec {
      public override readonly metadata = metadataCodec;
    },
  ).physical;
  const adaptive = createAdaptiveMetadata(
    "metadata-delegation",
    engine.references,
    undefined,
    {},
    metadataCodec,
  );
  const policy = { maxKeys: 64, maxNodeBytes: 4096 };
  expect(adaptive.decodeIndexPolicy(adaptive.encodeIndexPolicy(policy))).toEqual(policy);
  expect(calls).toContain("index-policy");
});
