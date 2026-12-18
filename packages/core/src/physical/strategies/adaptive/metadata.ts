import { randomUUID } from "node:crypto";
import type { MetadataStorageStrategy } from "../../contracts/metadata-storage-strategy.js";
import type { PhysicalReferenceStrategy } from "../../contracts/physical-reference-strategy.js";
import type {
  Manifest,
  AtomicControlHead,
  IdempotencyLedger,
  CommitRecord,
} from "../../../commit/metadata-models.js";
import {
  TRANSACTION_ID,
  validateManifest,
  validateControlOwnership,
} from "../../../commit/metadata-validation.js";
import { validateOwnership } from "../../../concurrency/ownership-validation.js";
import {
  normalizeCollection,
  type CollectionDefinition,
} from "../../../catalog/collection-schema-model.js";
import { restoreStatisticsEntries } from "../../../query/statistics/persisted-statistics-validation.js";
import { storageNamespace } from "../../../security/storage-namespace.js";
import { digest, frame, unframe, type BinaryFamily, MAX_BINARY_BYTES } from "./binary.js";
import { decodeValue, encodeValue } from "./values.js";
import type { PersistedStatistics } from "../../../query/statistics/statistics.types.js";
import type { IndexPagePolicy } from "../../contracts/index-storage-strategy.js";
import { createBinaryIndexes } from "./indexes.js";

function record(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid APSE metadata object");
}

function shape(value: Record<string, unknown>, fields: readonly string[]): void {
  if (Object.keys(value).sort().join() !== [...fields].sort().join())
    throw new Error("Invalid APSE metadata shape");
}

const number = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function createAdaptiveMetadata(
  namespace: string,
  references: PhysicalReferenceStrategy,
  physical?: { snapshot(): unknown; restore(value: unknown): void },
) {
  storageNamespace(namespace);

  function encode(family: BinaryFamily, value: unknown): Uint8Array {
    return frame(family, encodeValue([namespace, value]));
  }

  function decode(family: BinaryFamily, bytes: Uint8Array): unknown {
    const value = decodeValue(unframe(family, bytes));

    if (!Array.isArray(value) || value.length !== 2 || value[0] !== namespace)
      throw new Error("Foreign APSE metadata namespace");

    return value[1];
  }

  function manifestData(manifest: Manifest): Record<string, unknown> {
    validateManifest(manifest, references);

    return {
      format: 1,
      transactionId: manifest.transactionId,
      commitHead: manifest.commitHead,
      primaryRoot: manifest.primaryRoot,
      indexRoots: Object.fromEntries(manifest.indexRoots),
      catalog: Object.fromEntries(
        [...manifest.catalog].map(([name, schema]) => [name, normalizeCollection(schema)]),
      ),
      layouts: Object.fromEntries(manifest.physicalLayouts ?? []),
      lineages: Object.fromEntries(manifest.physicalLineages ?? []),
      maintenance: Object.fromEntries(manifest.physicalMaintenance ?? []),
    };
  }

  function manifestValue(value: unknown): Manifest {
    record(value);
    shape(value, [
      "format",
      "transactionId",
      "commitHead",
      "primaryRoot",
      "indexRoots",
      "catalog",
      "layouts",
      "lineages",
      "maintenance",
    ]);

    if (
      value.format !== 1 ||
      typeof value.transactionId !== "string" ||
      (value.commitHead !== null && typeof value.commitHead !== "string") ||
      (value.primaryRoot !== null && typeof value.primaryRoot !== "string")
    )
      throw new Error("Invalid APSE manifest metadata");

    record(value.indexRoots);
    record(value.catalog);
    record(value.layouts);
    record(value.lineages);
    record(value.maintenance);

    const physicalMaintenance = new Map<string, number>();

    for (const [name, time] of Object.entries(value.maintenance)) {
      if (!number(time)) throw new Error("Invalid physical maintenance timestamp");
      physicalMaintenance.set(name, time);
    }

    const physicalLineages = new Map<string, string>();

    for (const [name, lineage] of Object.entries(value.lineages)) {
      if (typeof lineage !== "string" || !TRANSACTION_ID.test(lineage))
        throw new Error("Invalid APSE collection lineage");

      physicalLineages.set(name, lineage);
    }

    const physicalLayouts = new Map<string, string>();

    for (const [name, reference] of Object.entries(value.layouts)) {
      if (
        typeof reference !== "string" ||
        !reference.startsWith(`${namespace}/adaptive/v1/layouts/`) ||
        !/^[A-Za-z0-9_-]{43}$/.test(reference.slice(`${namespace}/adaptive/v1/layouts/`.length))
      )
        throw new Error("Invalid APSE layout binding");

      references.validateAuxiliary!(reference);
      physicalLayouts.set(name, reference);
    }

    const indexRoots = new Map<string, string | null>();

    for (const [name, root] of Object.entries(value.indexRoots)) {
      if (root !== null && typeof root !== "string") throw new Error("Invalid APSE index root");
      indexRoots.set(name, root);
    }

    const catalog = new Map<string, CollectionDefinition>();

    for (const [name, schema] of Object.entries(value.catalog)) {
      record(schema);
      catalog.set(name, normalizeCollection(schema as unknown as CollectionDefinition));
    }

    const manifest: Manifest = {
      format: 1,
      transactionId: value.transactionId,
      commitHead: value.commitHead,
      primaryRoot: value.primaryRoot,
      indexRoots,
      catalog,
      ...(physicalLayouts.size ? { physicalLayouts } : {}),
      ...(physicalLineages.size ? { physicalLineages } : {}),
      ...(physicalMaintenance.size ? { physicalMaintenance } : {}),
    };

    validateManifest(manifest, references);

    for (const name of physicalMaintenance.keys())
      if (
        name !== "primary" &&
        !indexRoots.has(name) &&
        !(name.startsWith("record-layout:") && catalog.has(name.slice("record-layout:".length)))
      )
        throw new Error("Undeclared APSE physical maintenance binding");

    for (const name of catalog.keys())
      if (!physicalLayouts.has(name) || !physicalLineages.has(name))
        throw new Error("Missing APSE physical catalog binding");

    for (const name of [...physicalLayouts.keys(), ...physicalLineages.keys()])
      if (!catalog.has(name)) throw new Error("Undeclared APSE physical catalog binding");

    return manifest;
  }

  function validateHead(value: unknown): { head: AtomicControlHead; manifest: Manifest } {
    record(value);

    shape(value, [
      "engine",
      "engineVersion",
      "format",
      "controlRevision",
      "dataGeneration",
      "manifest",
      "lockRoot",
      "leaseRoot",
      "fencingSequence",
      "outcomeRoot",
    ]);

    if (
      value.engine !== "adaptive" ||
      value.engineVersion !== 1 ||
      value.format !== 1 ||
      typeof value.controlRevision !== "string" ||
      !TRANSACTION_ID.test(value.controlRevision) ||
      typeof value.dataGeneration !== "string"
    )
      throw new Error("Incompatible APSE engine identity/version");

    const head = value as unknown as AtomicControlHead;

    validateControlOwnership(head, references);

    const manifest = manifestValue(value.manifest);

    if (value.dataGeneration !== (manifest.transactionId || "initial"))
      throw new Error("APSE data generation mismatch");

    return { head, manifest };
  }

  function sequences(value: unknown): Record<string, number> {
    record(value);

    for (const counter of Object.values(value))
      if (!number(counter)) throw new Error("Invalid APSE sequence counter");

    return value as Record<string, number>;
  }

  function idempotency(value: unknown): IdempotencyLedger {
    record(value);

    for (const entry of Object.values(value)) {
      record(entry);
      shape(entry, ["id", "expires"]);

      if (typeof entry.id !== "string" || !TRANSACTION_ID.test(entry.id) || !number(entry.expires))
        throw new Error("Invalid APSE idempotency entry");
    }

    return value as IdempotencyLedger;
  }

  function commit(value: unknown): CommitRecord {
    if (
      !Array.isArray(value) ||
      value.length !== 2 ||
      typeof value[0] !== "string" ||
      !TRANSACTION_ID.test(value[0]) ||
      (value[1] !== null && typeof value[1] !== "string")
    )
      throw new Error("Invalid APSE commit record");

    if (value[1] !== null) references.validateCommitKey(value[1]);

    return { format: 1, transactionId: value[0], previous: value[1] };
  }

  const metadata: MetadataStorageStrategy & {
    encodeSequences(value: Readonly<Record<string, number>>): Uint8Array;
    encodeIndexPolicy(value: IndexPagePolicy): Uint8Array;
    decodeIndexPolicy(bytes: Uint8Array): IndexPagePolicy;
  } = {
    encodeMigration(value) {
      return encode("DBX1", value);
    },
    decodeMigration(bytes) {
      const value = decode("DBX1", bytes);
      record(value);
      return value;
    },
    maxManifestBytes: MAX_BINARY_BYTES,
    encodeManifest(manifest) {
      return this.encodeControlHead({
        format: 1,
        controlRevision: randomUUID(),
        dataGeneration: manifest.transactionId || "initial",
        manifest: manifestData(manifest),
        lockRoot: null,
        leaseRoot: null,
        fencingSequence: "0",
        outcomeRoot: null,
      });
    },
    decodeManifest(bytes) {
      return validateHead(decode("DBH1", bytes)).manifest;
    },
    manifestFromControlHead(head) {
      const value = validateHead({ ...head, engine: "adaptive", engineVersion: 1 });
      return value.manifest;
    },
    encodeControlHead(head) {
      const value = { ...head, engine: "adaptive", engineVersion: 1 };
      validateHead(value);
      return encode("DBH1", value);
    },
    decodeControlHead(bytes) {
      return validateHead(decode("DBH1", bytes)).head;
    },
    encodeCommitRecord(value) {
      if (value.format !== 1) throw new Error("Invalid APSE commit format");

      const tuple = [value.transactionId, value.previous];

      commit(tuple);

      return encode("DBC1", tuple);
    },
    decodeCommitRecord(bytes, key) {
      if (bytes.length > 2048) throw new Error("APSE commit record too large");

      const value = commit(decode("DBC1", bytes));

      if (references.commitKey(value.transactionId, bytes) !== key)
        throw new Error("APSE commit identity mismatch");

      return value;
    },
    encodeOwnership(value, lease) {
      validateOwnership(value, lease);
      return encode(lease ? "DBE1" : "DBL1", value);
    },
    decodeOwnership(bytes, lease) {
      const value = decode(lease ? "DBE1" : "DBL1", bytes);

      validateOwnership(value, lease);

      return value;
    },
    encodeOutcome(id, status) {
      if (!TRANSACTION_ID.test(id) || (status !== "committed" && status !== "not_committed"))
        throw new Error("Invalid APSE outcome");

      return encode("DBO1", [id, status === "committed" ? 1 : 0]);
    },
    decodeOutcome(bytes, id) {
      const value = decode("DBO1", bytes);

      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        value[0] !== id ||
        !TRANSACTION_ID.test(id) ||
        (value[1] !== 0 && value[1] !== 1)
      )
        throw new Error("APSE outcome identity mismatch");

      return value[1] ? "committed" : "not_committed";
    },
    encodeIdempotency(value) {
      return encode("DBI1", idempotency(value));
    },
    decodeIdempotency(bytes) {
      return idempotency(decode("DBI1", bytes));
    },
    encodeSequences(value) {
      return encode("DBQ1", sequences(value));
    },
    decodeSequences(bytes) {
      return sequences(decode("DBQ1", bytes));
    },
    encodeIndexPolicy(value) {
      const policy = createBinaryIndexes(value).resolvePagePolicy();

      return encode("DBT1", [policy.maxKeys, policy.maxNodeBytes]);
    },
    decodeIndexPolicy(bytes) {
      const value = decode("DBT1", bytes);

      if (!Array.isArray(value) || value.length !== 2 || !number(value[0]) || !number(value[1]))
        throw new Error("Invalid APSE index policy");

      return createBinaryIndexes({ maxKeys: value[0], maxNodeBytes: value[1] }).resolvePagePolicy();
    },
    encodeStatistics(value: readonly PersistedStatistics[]) {
      if (value.length > 1024) throw new Error("APSE statistics entry limit exceeded");

      const entries = value.map((entry) => ({
        ...Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined)),
        schemaSignature: Buffer.from(digest(Buffer.from(entry.schemaSignature))).toString("hex"),
        indexes: entry.indexes.map((index) => ({
          ...index,
          distinctPrefixesExact: index.distinctPrefixes.map(() => false),
        })),
        fields: entry.fields.map((field) => ({
          ...field,
          distinctValuesExact: false,
          valueCounts: [],
        })),
      }));

      return encode("DBS1", { entries, physical: physical?.snapshot() ?? null });
    },
    decodeStatistics(bytes, catalog) {
      const payload = decode("DBS1", bytes);

      record(payload);
      shape(payload, ["entries", "physical"]);

      const entries = payload.entries;

      if (!Array.isArray(entries) || entries.length > 1024)
        throw new Error("Invalid APSE statistics entries");

      physical?.restore(payload.physical);

      return restoreStatisticsEntries(entries, catalog);
    },
  };

  return Object.freeze(metadata);
}
