import type { DocumentRecord } from "../../../catalog/collection-schema-model.js";
import type { PhysicalCodec, RecordCodec } from "../../contracts/physical-codec.js";
import {
  decodeSegmentedRecord,
  encodeSegmentedRecord,
  isSegmentedRecord,
  planStorageRead,
  MAX_RECORD_DIRECTORY_BYTES,
} from "./segmented-format.js";
import { encodeOwnedDocument } from "../../../catalog/collection-schema-model.js";
import { JSONCodec } from "../json/json-codec.js";
import { assertDigest, sha256 } from "../../../integrity/integrity.js";

const decoder = new TextDecoder("utf-8", { fatal: true });

function decodeJson(bytes: Uint8Array): DocumentRecord {
  const value: unknown = JSON.parse(decoder.decode(bytes));
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid stored document");
  return value as DocumentRecord;
}

export class SegmentedCodec implements PhysicalCodec {
  public readonly id = "segmented-v1";
  private readonly json = new JSONCodec();
  public readonly pages = this.json.pages;
  public readonly metadata = this.json.metadata;
  public readonly references = this.json.references;
  public readonly records: RecordCodec = Object.freeze<RecordCodec>({
    capabilities() {
      return {
        encode: { kind: "schema-independent" },
        decode: { kind: "complete-record", layoutRequired: false },
        fieldDecode: { kind: "whole-record-projection" },
        fieldRead: { kind: "storage-ranges", authentication: "per-field" },
        sizes: { serialized: true, logical: true },
      };
    },
    encode(value, _schema, _layout, limits, encoding) {
      return limits
        ? encodeOwnedDocument(value, limits, encoding)
        : new TextEncoder().encode(JSON.stringify(value));
    },
    finalize(bytes) {
      return encodeSegmentedRecord(bytes);
    },
    encodeDetailed(value) {
      const logical = new TextEncoder().encode(JSON.stringify(value)),
        bytes = encodeSegmentedRecord(logical);
      return {
        bytes,
        serializedSize: bytes.byteLength,
        logicalSize: logical.byteLength,
        integrity: { algorithm: "sha-256", digest: sha256(bytes) },
        representation: { kind: "self-describing" },
      };
    },
    decode(bytes, _schema, _layout, maxDocumentBytes) {
      if (isSegmentedRecord(bytes)) return decodeSegmentedRecord(bytes, maxDocumentBytes);
      if (bytes.byteLength > (maxDocumentBytes ?? Infinity))
        throw new Error("Stored record exceeds document byte limit");
      return decodeJson(bytes);
    },
    finalizationWorkingBytes(bytes) {
      return bytes.byteLength * 8 + MAX_RECORD_DIRECTORY_BYTES * 4;
    },
    serializedSize(value) {
      return this.encode(value).byteLength;
    },
    logicalSize(value) {
      return new TextEncoder().encode(JSON.stringify(value)).byteLength;
    },
    planStorageRead,
    verifyReference(reference, bytes) {
      const selective = Boolean(planStorageRead(reference));
      if (selective !== isSegmentedRecord(bytes))
        throw new Error("Document encoding does not match immutable reference");
    },
    decodeFields(bytes, fields) {
      const document = this.decode(bytes);
      return new Map(
        fields
          .filter((field) => Object.hasOwn(document, field))
          .map((field) => [field, document[field]]),
      );
    },
  });
}
