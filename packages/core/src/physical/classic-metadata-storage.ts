import { decodeIdempotency, encodeIdempotency, decodeSequences } from "./classic-ledger-storage.js";
import { encodeOwnership, decodeOwnership } from "./classic-ownership-storage.js";
import { encodeOutcome, decodeOutcome } from "./classic-outcome-storage.js";
import {
  encodeManifest,
  decodeManifest,
  encodeControlHead,
  decodeControlHead,
} from "./classic-manifest-storage.js";
import { encodeCommitRecord, decodeCommitRecord } from "./classic-commit-storage.js";
import { encodeStatistics, decodeStatistics } from "../query/statistics/statistics-persistence.js";
import type { MetadataStorageStrategy } from "./physical-storage-strategy.js";

export const classicMetadata: MetadataStorageStrategy = Object.freeze({
  decodeIdempotency,
  encodeIdempotency,
  decodeSequences,
  encodeOwnership,
  decodeOwnership,
  encodeOutcome,
  decodeOutcome,
  encodeManifest,
  decodeManifest,
  encodeControlHead,
  decodeControlHead,
  encodeCommitRecord,
  decodeCommitRecord,
  encodeStatistics,
  decodeStatistics,
});
