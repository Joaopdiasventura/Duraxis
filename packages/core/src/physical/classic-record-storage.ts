import type { RecordDirectory, FieldSegment } from "../catalog/segmented-record.js";
import type { DocumentRecord } from "../catalog/collection-schema.js";
import { ResourceExhaustedError } from "../resources/resource-manager.js";
import {
  isSegmentedRecord,
  decodeSegmentedRecord,
  encodeSegmentedRecord,
  decodeRecordDirectory,
  MAX_RECORD_DIRECTORY_BYTES,
  RECORD_HEADER_BYTES,
} from "../catalog/segmented-record.js";
import { assertDigest } from "../integrity/integrity.js";

export function decodeClassicDocument(bytes: Uint8Array, maxBytes = Infinity): DocumentRecord {
  if (isSegmentedRecord(bytes)) return decodeSegmentedRecord(bytes, maxBytes);
  if (bytes.byteLength > maxBytes) throw new ResourceExhaustedError("documentBytes", maxBytes);

  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

  if (!parsed || typeof parsed != "object" || Array.isArray(parsed))
    throw new Error("Invalid stored document");

  return parsed as DocumentRecord;
}

export const classicRecords = Object.freeze({
  decode: decodeClassicDocument,
  isSegmented: isSegmentedRecord,
  encodeForStorage: (data: Uint8Array, segmented: boolean): Uint8Array =>
    segmented ? encodeSegmentedRecord(data) : data,
  fieldOffset: (directory: RecordDirectory, field: FieldSegment): number =>
    directory.directoryBytes + field.offset,
  decodeDirectory: decodeRecordDirectory,
  maxDirectoryBytes: MAX_RECORD_DIRECTORY_BYTES,
  headerBytes: RECORD_HEADER_BYTES,
  directoryByteLength: (data: Uint8Array): number =>
    new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(8, false),
  decodeField(data: Uint8Array, digest: string): unknown {
    assertDigest(data, digest);
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
  },
});
