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
    maxManifestBytes: MAX_MANIFEST_BYTES,
    decodeIdempotency,
    encodeIdempotency,
    decodeSequences,
    encodeOwnership,
    decodeOwnership,
    encodeOutcome,
    decodeOutcome,
    encodeManifest: (value) => encodeManifest(value, references),
    decodeManifest: (bytes) => decodeManifest(bytes, references),
    encodeControlHead: (value) => encodeControlHead(value, references),
    decodeControlHead: (bytes) => decodeControlHead(bytes, references),
    encodeCommitRecord,
    decodeCommitRecord: (bytes, key) => decodeCommitRecord(bytes, references, key),
    encodeStatistics,
    decodeStatistics,
  });
}
