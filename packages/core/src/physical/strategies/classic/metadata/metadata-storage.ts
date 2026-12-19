import { decodeIdempotency, encodeIdempotency, decodeSequences } from "./ledger-codec.js";
import { encodeOwnership, decodeOwnership } from "./ownership-codec.js";
import { encodeOutcome, decodeOutcome } from "./outcome-codec.js";
import {
  MAX_MANIFEST_BYTES,
  encodeManifest,
  decodeManifest,
  encodeControlHead,
  decodeControlHead,
} from "./manifest-codec.js";
import { encodeCommitRecord, decodeCommitRecord } from "./commit-codec.js";
import { encodeStatistics, decodeStatistics } from "./statistics-codec.js";
import type { MetadataStorageStrategy } from "../../../contracts/metadata-storage-strategy.js";

import type { PhysicalReferenceStrategy } from "../../../contracts/physical-reference-strategy.js";
import type { MetadataCodec } from "../../../contracts/physical-codec.js";
export function createClassicMetadata(
  references: PhysicalReferenceStrategy,
  codec?: MetadataCodec,
): MetadataStorageStrategy {
  return Object.freeze<MetadataStorageStrategy>({
    encodeMigration(value) {
      const payload = { identity: "duraxis.physical-migration", format: 1, value };
      return (
        codec?.encode("migration", payload) ?? new TextEncoder().encode(JSON.stringify(payload))
      );
    },
    decodeMigration(bytes) {
      const parsed =
        codec?.decode("migration", bytes) ??
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

      if (
        !parsed ||
        parsed.identity !== "duraxis.physical-migration" ||
        parsed.format !== 1 ||
        !parsed.value ||
        typeof parsed.value !== "object" ||
        Array.isArray(parsed.value)
      )
        throw new Error("Invalid physical migration progress");

      return parsed.value;
    },
    maxManifestBytes: MAX_MANIFEST_BYTES,
    decodeIdempotency,
    encodeIdempotency,
    decodeSequences: (bytes) => codec?.decode("sequences", bytes) ?? decodeSequences(bytes),
    encodeSequences: (value) =>
      codec?.encode("sequences", value) ?? new TextEncoder().encode(JSON.stringify(value)),
    encodeOwnership,
    decodeOwnership,
    encodeOutcome,
    decodeOutcome,
    encodeManifest: (value) => encodeManifest(value, references),
    decodeManifest: (bytes) => decodeManifest(bytes, references),
    manifestFromControlHead: (value) =>
      decodeManifest(encodeControlHead(value, references), references),
    encodeControlHead: (value) => encodeControlHead(value, references),
    decodeControlHead: (bytes) => decodeControlHead(bytes, references),
    encodeCommitRecord,
    decodeCommitRecord: (bytes, key) => decodeCommitRecord(bytes, references, key),
    encodeStatistics,
    decodeStatistics,
  });
}
