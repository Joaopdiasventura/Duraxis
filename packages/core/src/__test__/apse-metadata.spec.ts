import { expect, it, vi } from "vitest";
import { createAdaptiveReferences } from "../physical/strategies/adaptive/references.js";
import { createAdaptiveMetadata } from "../physical/strategies/adaptive/metadata.js";
import { emptyManifest } from "../commit/metadata-models.js";
import { frame, unframe } from "../physical/strategies/adaptive/binary.js";
import { decodeValue, encodeValue } from "../physical/strategies/adaptive/values.js";
import { createClassicEngine } from "../physical/strategies/classic/classic-engine.js";
import {
  collectionSchemaSignature,
  normalizeCollection,
} from "../catalog/collection-schema-model.js";
import type { PersistedStatistics } from "../query/statistics/statistics.types.js";

const id = "00000000-0000-4000-8000-000000000001";
const refs = createAdaptiveReferences("test"),
  metadata = createAdaptiveMetadata("test", refs);

it("round trips all control, transaction and administrative metadata without JSON staging", () => {
  const json = vi.spyOn(JSON, "stringify").mockImplementation(() => {
    throw Error("JSON staging");
  });
  try {
    const bytes = metadata.encodeManifest(emptyManifest()),
      head = metadata.decodeControlHead(bytes);
    expect(metadata.decodeManifest(bytes)).toEqual(emptyManifest());
    expect(metadata.encodeControlHead(head)).toEqual(bytes);
    const data = metadata.encodeCommitRecord({ format: 1, transactionId: id, previous: null }),
      key = refs.commitKey(id, data);
    expect(metadata.decodeCommitRecord(data, key)).toEqual({
      format: 1,
      transactionId: id,
      previous: null,
    });
    expect(() =>
      metadata.decodeCommitRecord(
        data,
        refs.commitKey("00000000-0000-4000-8000-000000000002", data),
      ),
    ).toThrow("identity");
    const lock = { ownerId: id, fencingToken: "123" };
    const lease = {
      ...lock,
      priority: "123",
      lockCount: 7,
      state: "active" as const,
      expiresAt: 12345,
    };
    expect(metadata.decodeOwnership(metadata.encodeOwnership(lock, false), false)).toEqual(lock);
    expect(metadata.decodeOwnership(metadata.encodeOwnership(lease, true), true)).toEqual(lease);
    const revoked = { ...lease, state: "revoked" as const, outcome: "aborted" as const };
    expect(metadata.decodeOwnership(metadata.encodeOwnership(revoked, true), true)).toEqual(
      revoked,
    );
    expect(() => metadata.encodeOwnership({ ...lease, priority: "122" }, true)).toThrow();
    for (const status of ["committed", "not_committed"] as const)
      expect(metadata.decodeOutcome(metadata.encodeOutcome(id, status), id)).toBe(status);
    expect(() =>
      metadata.decodeOutcome(metadata.encodeOutcome(id, "committed"), "foreign"),
    ).toThrow();
    const sequences = { "items/id": 123 };
    expect(metadata.decodeSequences(metadata.encodeSequences(sequences))).toEqual(sequences);
    const ledger = { request: { id, expires: 100 } };
    expect(metadata.decodeIdempotency(metadata.encodeIdempotency(ledger))).toEqual(ledger);
    expect(() => metadata.encodeSequences({ invalid: -1 })).toThrow();
    const policy = { maxKeys: 4096, maxNodeBytes: 8192 };
    expect(metadata.decodeIndexPolicy(metadata.encodeIndexPolicy(policy))).toEqual(policy);
    expect(metadata.decodeStatistics(metadata.encodeStatistics([]), new Map())).toEqual([]);
  } finally {
    json.mockRestore();
  }
});

it("binds schemas, generations, roots, identities, families and namespaces", () => {
  const schema = normalizeCollection({
    name: "items",
    fields: { id: { type: "string", primary: true } },
    indexes: [],
  });
  const manifest = { ...emptyManifest(), catalog: new Map([[schema.name, schema]]) };
  const bytes = metadata.encodeManifest(manifest);
  expect(metadata.decodeManifest(bytes)).toEqual(manifest);
  expect(() =>
    createAdaptiveMetadata("foreign", createAdaptiveReferences("foreign")).decodeManifest(bytes),
  ).toThrow("namespace");
  expect(() =>
    createClassicEngine({ namespace: "test" }).physical.metadata.decodeManifest(bytes),
  ).toThrow();
  const raw = decodeValue(unframe("DBH1", bytes)) as [string, Record<string, unknown>];
  for (const changes of [
    { engineVersion: 2 },
    { engine: "classic" },
    { dataGeneration: "foreign" },
    { lockRoot: "foreign" },
    { fencingSequence: "-1" },
  ]) {
    expect(() =>
      metadata.decodeControlHead(frame("DBH1", encodeValue([raw[0], { ...raw[1], ...changes }]))),
    ).toThrow();
  }
  for (let i = 0; i < bytes.length; i++) {
    const bad = bytes.slice();
    bad[i] = bad[i]! ^ 1;
    expect(() => metadata.decodeManifest(bad)).toThrow();
  }
  expect(() => metadata.decodeSequences(metadata.encodeIdempotency({}))).toThrow();
});

it("restores bounded statistics with the shared lifecycle and schema validators", () => {
  const schema = normalizeCollection({
    name: "items",
    fields: { id: { type: "string", primary: true } },
    indexes: [],
  });
  const catalog = new Map([[schema.name, schema]]);
  const value: PersistedStatistics = {
    collection: schema.name,
    schemaSignature: collectionSchemaSignature(schema)!,
    generation: id,
    recordCount: 2,
    totalRecordBytes: 40,
    averageRecordBytes: 20,
    sampleSize: 2,
    confidence: 1,
    fields: [],
    indexes: [],
    analyzedGeneration: id,
    analyzedAt: 100,
    mutationCount: 0,
    revision: 1,
    recordCountExact: true,
    lifecycle: {
      baseConfidence: 1,
      baseExact: true,
      mutations: 0,
      puts: 0,
      deletes: 0,
      unknown: false,
    },
  };
  const bytes = metadata.encodeStatistics([value]);
  expect(metadata.decodeStatistics(bytes, catalog)).toEqual([value]);
  expect(metadata.decodeStatistics(bytes, new Map())).toEqual([]);
  const bad = metadata.encodeStatistics([{ ...value, confidence: 2 }]);
  expect(metadata.decodeStatistics(bad, catalog)).toEqual([]);
});
