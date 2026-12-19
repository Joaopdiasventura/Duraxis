import type {
  AtomicControlHead,
  CommitRecord,
  DurableOutcome,
  IdempotencyLedger,
  Manifest,
  OwnershipLease,
  OwnershipLock,
} from "../../../../commit/metadata-models.js";
import {
  TRANSACTION_ID,
  validateControlOwnership,
  validateManifest,
} from "../../../../commit/metadata-validation.js";
import { validateOwnership } from "../../../../concurrency/ownership-validation.js";
import { restoreStatisticsEntries } from "../../../../query/statistics/persisted-statistics-validation.js";
import {
  normalizeCollection,
  type CollectionDefinition,
} from "../../../../catalog/collection-schema-model.js";
import type { PersistedStatistics } from "../../../../query/statistics/statistics.types.js";
import type { MetadataCodec } from "../../../contracts/physical-codec.js";
import type { MetadataStorageStrategy } from "../../../contracts/metadata-storage-strategy.js";
import type { PhysicalReferenceStrategy } from "../../../contracts/physical-reference-strategy.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid ${name}`);
  return value as Record<string, unknown>;
}

function manifest(value: unknown): Manifest {
  const data = object(value, "manifest");
  if (data.catalog instanceof Map && data.indexRoots instanceof Map) return value as Manifest;
  const catalog = object(data.catalog, "manifest catalog"),
    indexRoots = object(data.indexRoots, "manifest index roots");
  return {
    format: data.format as 1,
    transactionId: data.transactionId as string,
    commitHead: data.commitHead as string | null,
    primaryRoot: data.primaryRoot as string | null,
    indexRoots: new Map(Object.entries(indexRoots) as [string, string | null][]),
    catalog: new Map(
      Object.entries(catalog).map(([name, schema]) => [
        name,
        normalizeCollection(schema as CollectionDefinition),
      ]),
    ),
    ...(typeof (data.physicalCodecIdentity ?? data.codecIdentity) === "string"
      ? { physicalCodecIdentity: (data.physicalCodecIdentity ?? data.codecIdentity) as string }
      : {}),
  };
}

export function createClassicMetadata(
  references: PhysicalReferenceStrategy,
  codec: MetadataCodec,
  codecIdentity = "json-v1",
): MetadataStorageStrategy {
  const builtinCompatible = new Set(["cpse-json-segmented-v1"]);

  function identity(value: Manifest): Manifest {
    if (value.physicalCodecIdentity === undefined) {
      if (!builtinCompatible.has(codecIdentity))
        throw new Error("Persisted physical codec identity is missing");
      return value;
    }
    if (
      value.physicalCodecIdentity !== codecIdentity &&
      !(builtinCompatible.has(value.physicalCodecIdentity) && builtinCompatible.has(codecIdentity))
    )
      throw new Error("Physical codec identity does not match persisted database");
    return value;
  }

  function persisted(value: Manifest): Manifest {
    validateManifest(value, references);
    return builtinCompatible.has(codecIdentity)
      ? value
      : { ...value, physicalCodecIdentity: codecIdentity };
  }

  function decodeCommit(bytes: Uint8Array): CommitRecord {
    const value = object(codec.decode("commit", bytes), "commit record") as unknown as CommitRecord;
    if (
      value.format !== 1 ||
      typeof value.transactionId !== "string" ||
      !UUID.test(value.transactionId) ||
      (value.previous !== null && typeof value.previous !== "string")
    )
      throw new Error("Invalid commit record");
    if (value.previous !== null) references.validateCommitKey(value.previous);
    return value;
  }

  return Object.freeze<MetadataStorageStrategy>({
    encodeMigration(value) {
      return codec.encode("migration", value);
    },
    decodeMigration(bytes) {
      return object(codec.decode("migration", bytes), "physical migration progress");
    },
    maxManifestBytes: Math.min(MAX_MANIFEST_BYTES, codec.maxBytes),
    decodeIdempotency(bytes) {
      return codec.decode("idempotency", bytes) as IdempotencyLedger;
    },
    encodeIdempotency(value) {
      return codec.encode("idempotency", value);
    },
    decodeSequences(bytes) {
      return codec.decode("sequences", bytes);
    },
    encodeSequences(value) {
      return codec.encode("sequences", value);
    },
    encodeOwnership(value: OwnershipLock | OwnershipLease, lease) {
      validateOwnership(value, lease);
      return codec.encode(lease ? "lease" : "lock", value);
    },
    decodeOwnership(bytes, lease) {
      const value = codec.decode(lease ? "lease" : "lock", bytes);
      validateOwnership(value, lease);
      return value;
    },
    encodeOutcome(id, status) {
      if (!UUID.test(id) || (status !== "committed" && status !== "not_committed"))
        throw new Error("Invalid transaction outcome");
      return codec.encode("outcome", [id, status]);
    },
    decodeOutcome(bytes, id): DurableOutcome {
      const value = object(codec.decode("outcome", bytes), "transaction outcome");
      if (
        value.id !== id ||
        !UUID.test(id) ||
        (value.status !== "committed" && value.status !== "not_committed")
      )
        throw new Error("Transaction outcome identity mismatch");
      return value.status;
    },
    encodeManifest(value: Manifest) {
      validateManifest(value, references);
      return codec.encode("manifest", persisted(value));
    },
    decodeManifest(bytes) {
      const value = identity(manifest(codec.decode("manifest", bytes)));
      validateManifest(value, references);
      return value;
    },
    manifestFromControlHead(value: AtomicControlHead) {
      validateControlOwnership(value, references);
      const decoded = identity(manifest(value.manifest));
      validateManifest(decoded, references);
      return decoded;
    },
    encodeControlHead(value) {
      validateControlOwnership(value, references);
      const decoded = manifest(value.manifest),
        physical = persisted(decoded);
      return codec.encode("control-head", {
        ...value,
        manifest: {
          ...value.manifest,
          ...(physical.physicalCodecIdentity
            ? { codecIdentity: physical.physicalCodecIdentity }
            : {}),
        },
      });
    },
    decodeControlHead(bytes) {
      const value = codec.decode("control-head", bytes) as AtomicControlHead;
      validateControlOwnership(value, references);
      identity(manifest(value.manifest));
      return value;
    },
    encodeCommitRecord(value) {
      if (value.format !== 1 || !UUID.test(value.transactionId))
        throw new Error("Unsupported commit record format");
      if (value.previous !== null) references.validateCommitKey(value.previous);
      return codec.encode("commit", value);
    },
    decodeCommitRecord(bytes, key) {
      if (bytes.byteLength > 2048) throw new Error("Commit record too large");
      const value = decodeCommit(bytes);
      if (references.commitKey(value.transactionId, bytes) !== key)
        throw new Error("Commit record identity mismatch");
      return value;
    },
    encodeStatistics(value: readonly PersistedStatistics[]) {
      return codec.encode("statistics", value);
    },
    decodeStatistics(bytes, catalog) {
      const entries = codec.decode("statistics", bytes);
      if (!Array.isArray(entries)) return [];
      return restoreStatisticsEntries(entries, catalog);
    },
  });
}
