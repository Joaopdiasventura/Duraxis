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
export function createClassicMetadata(
  references: PhysicalReferenceStrategy,
): MetadataStorageStrategy {
  return Object.freeze<MetadataStorageStrategy>({
    encodeMigration(value) {
      return new TextEncoder().encode(
        JSON.stringify({ identity: "duraxis.physical-migration", format: 1, value }),
      );
    },
    decodeMigration(bytes) {
      const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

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
    decodeSequences,
    encodeSequences: (value) => new TextEncoder().encode(JSON.stringify(value)),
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
