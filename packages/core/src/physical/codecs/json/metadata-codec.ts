import type { MetadataCodec, MetadataFamily } from "../../contracts/physical-codec.js";
import type { Manifest, AtomicControlHead, CommitRecord } from "../../../commit/metadata-models.js";
import type { PersistedStatistics } from "../../../query/statistics/statistics.types.js";
import {
  encodeManifest,
  decodeManifest,
  encodeControlHead,
  decodeControlHead,
} from "./metadata/manifest-format.js";
import { encodeCommitRecord, decodeCommitRecord } from "./metadata/commit-format.js";
import { encodeStatistics, decodeStatisticsEntries } from "./metadata/statistics-format.js";
import { encodeOwnership, decodeOwnership } from "./metadata/ownership-format.js";
import { encodeOutcome, decodeOutcome } from "./metadata/outcome-format.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function json(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

function parse(bytes: Uint8Array): unknown {
  return JSON.parse(decoder.decode(bytes)) as unknown;
}

function isAdaptiveEnvelope(kind: MetadataFamily, value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string") return false;
  if (kind === "outcome") return Array.isArray(value[1]);
  return true;
}

function encode(kind: MetadataFamily, value: unknown): Uint8Array {
  if (isAdaptiveEnvelope(kind, value)) return json(value);

  switch (kind) {
    case "manifest":
      return encodeManifest(value as Manifest);
    case "control-head":
      return encodeControlHead(value as AtomicControlHead);
    case "commit":
      return encodeCommitRecord(value as CommitRecord);
    case "statistics":
      if (!Array.isArray(value)) throw new Error("Invalid statistics metadata");
      return encodeStatistics(value as readonly PersistedStatistics[]);
    case "lock":
      return encodeOwnership(value as never, false);
    case "lease":
      return encodeOwnership(value as never, true);
    case "outcome": {
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        typeof value[0] !== "string" ||
        (value[1] !== "committed" && value[1] !== "not_committed")
      )
        throw new Error("Invalid transaction outcome metadata");
      return encodeOutcome(value[0], value[1]);
    }
    case "idempotency":
    case "sequences":
      return json(value);
    case "migration": {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("Invalid physical migration progress");
      const progress = value as Record<string, unknown>;
      return json({ identity: "duraxis.physical-migration", format: 1, value: progress });
    }
    case "index-policy":
      return json(value);
  }
}

function decode(kind: MetadataFamily, bytes: Uint8Array): unknown {
  if (kind === "outcome") {
    const decoded = decoder.decode(bytes),
      match = /^duraxis\.stable\.outcome:1\|(committed|not_committed)\|([0-9a-f-]+)$/.exec(decoded);
    if (match) return { id: match[2], status: match[1] };
    if (decoded.startsWith("duraxis.")) throw new Error("Transaction outcome identity mismatch");
  }
  let parsed: unknown;
  try {
    parsed = parse(bytes);
  } catch (error) {
    if (kind === "statistics") return [];
    if (kind === "outcome")
      throw new Error("Transaction outcome identity mismatch", { cause: error });
    throw error;
  }
  if (isAdaptiveEnvelope(kind, parsed)) return parsed;

  if (kind === "statistics") {
    return decodeStatisticsEntries(bytes);
  }

  if (kind === "control-head") return decodeControlHead(bytes);
  if (kind === "manifest") return decodeManifest(bytes);
  if (kind === "commit") return decodeCommitRecord(bytes);
  if (kind === "lock") return decodeOwnership(bytes, false);
  if (kind === "lease") return decodeOwnership(bytes, true);
  if (kind === "outcome") throw new Error("Transaction outcome identity mismatch");
  const value = parsed;
  if (kind === "migration" && !Array.isArray(value)) {
    if (
      !value ||
      typeof value !== "object" ||
      (value as Record<string, unknown>).identity !== "duraxis.physical-migration" ||
      (value as Record<string, unknown>).format !== 1
    )
      throw new Error("Invalid physical migration progress");
    return (value as Record<string, unknown>).value;
  }
  return value;
}

export const jsonMetadataCodec: MetadataCodec = Object.freeze<MetadataCodec>({
  maxBytes: 16 * 1024 * 1024,
  encode,
  decode,
  validate(kind, bytes) {
    decode(kind, bytes);
  },
});
