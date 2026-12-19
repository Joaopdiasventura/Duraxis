import type {
  DocumentRecord,
  CollectionDefinition,
} from "../../../catalog/collection-schema-model.js";
import { encodeOwnedDocument } from "../../../catalog/collection-schema-model.js";
import type { ResourceLimits } from "../../../resources/resource-manager.js";
import type { PhysicalCodec, RecordCodec } from "../../contracts/physical-codec.js";
import { ResourceExhaustedError } from "../../../resources/resource-manager.js";
import { sha256 } from "../../../integrity/integrity.js";
import { classicJsonPages } from "../shared/classic-pages.js";
import { jsonMetadataCodec, utf8ReferenceCodec } from "../shared/basic-codec-components.js";
import {
  decodeSegmentedRecord,
  isSegmentedRecord,
  createObjectSuffix,
  parseObjectSuffix,
  planStorageRead,
  verifyObjectSuffix,
} from "../segmented/segmented-format.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function decodeJson(bytes: Uint8Array, maxDocumentBytes = Infinity): DocumentRecord {
  if (bytes.byteLength > maxDocumentBytes)
    throw new ResourceExhaustedError("documentBytes", maxDocumentBytes);
  if (Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "DBO1")
    throw new Error("Stored record uses an incompatible binary codec");
  if (isSegmentedRecord(bytes)) return decodeSegmentedRecord(bytes, maxDocumentBytes);
  const value: unknown = JSON.parse(decoder.decode(bytes));
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid stored document");
  return value as DocumentRecord;
}

export class JSONCodec implements PhysicalCodec {
  public readonly id = "json-v1";
  public readonly pages = classicJsonPages;
  public readonly metadata = jsonMetadataCodec;
  public readonly references = Object.freeze({
    ...utf8ReferenceCodec,
    createObjectSuffix,
    parseObjectSuffix,
    verifyObjectSuffix,
  });
  public readonly records: RecordCodec = Object.freeze<RecordCodec>({
    capabilities() {
      return {
        encode: { kind: "schema-independent" },
        decode: { kind: "complete-record", layoutRequired: false },
        fieldDecode: { kind: "whole-record-projection" },
        fieldRead: { kind: "whole-record" },
        sizes: { serialized: true, logical: true },
      };
    },
    encode(value, _schema, _layout, limits, encoding) {
      if (limits) return encodeOwnedDocument(value, limits, encoding);
      return encoder.encode(JSON.stringify(value));
    },
    finalize(bytes) {
      return bytes;
    },
    encodeDetailed(value) {
      const bytes = encoder.encode(JSON.stringify(value));
      return {
        bytes,
        serializedSize: bytes.byteLength,
        logicalSize: bytes.byteLength,
        integrity: { algorithm: "sha-256", digest: sha256(bytes) },
        representation: { kind: "self-describing" },
      };
    },
    decode(bytes, _schema, _layout, maxDocumentBytes) {
      return decodeJson(bytes, maxDocumentBytes);
    },
    serializedSize(value, schema, layout) {
      return this.encode(value, schema, layout).byteLength;
    },
    logicalSize(value) {
      return encoder.encode(JSON.stringify(value)).byteLength;
    },
    planStorageRead,
    verifyReference(reference, bytes) {
      if (Boolean(planStorageRead(reference)) !== isSegmentedRecord(bytes))
        throw new Error("Document encoding does not match immutable reference");
    },
    decodeFields(bytes, fields) {
      const value = decodeJson(bytes);
      return new Map(
        fields.filter((field) => Object.hasOwn(value, field)).map((field) => [field, value[field]]),
      );
    },
  });
}

export type { CollectionDefinition };

export function decodeDocument(bytes: Uint8Array, maxBytes = Infinity): DocumentRecord {
  return decodeJson(bytes, maxBytes);
}
