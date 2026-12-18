import type { StorageRangeObject } from "@duraxis/storage";
import type { RecordFieldRange } from "../../../contracts/record-storage-strategy.js";
import { sha256 } from "../../../../integrity/integrity.js";
import { estimateBytes } from "../../../../resources/resource-manager.js";
import type {
  RecordStorageStrategy,
  RecordProjectionRead,
} from "../../../contracts/record-storage-strategy.js";
import type { classicReferences } from "../references/reference-storage.js";
import type { DocumentRecord } from "../../../../catalog/collection-schema-model.js";
import { encodeOwnedDocument } from "../../../../catalog/collection-schema-model.js";
import { ResourceExhaustedError } from "../../../../resources/resource-manager.js";
import {
  isSegmentedRecord,
  decodeSegmentedRecord,
  encodeSegmentedRecord,
  decodeRecordDirectory,
  MAX_RECORD_DIRECTORY_BYTES,
} from "./segmented-record.js";
import { assertDigest } from "../../../../integrity/integrity.js";

export function decodeDocument(bytes: Uint8Array, maxBytes = Infinity): DocumentRecord {
  if (isSegmentedRecord(bytes)) return decodeSegmentedRecord(bytes, maxBytes);
  if (bytes.byteLength > maxBytes) throw new ResourceExhaustedError("documentBytes", maxBytes);

  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

  if (!parsed || typeof parsed != "object" || Array.isArray(parsed))
    throw new Error("Invalid stored document");

  return parsed as DocumentRecord;
}

const projectionMethods = Object.freeze({
  workingBytes(this: RecordProjectionRead, cached: boolean) {
    return this.range.length * (cached ? 3 : 8);
  },
  decodeMetadata(this: RecordProjectionRead, response: StorageRangeObject) {
    assertDigest(response.data, this.expectedDigest);

    const directory = decodeRecordDirectory(response.data);

    if (
      response.objectSize !== this.recordBytes ||
      response.objectSize !== directory.directoryBytes + directory.payloadBytes
    )
      throw new Error("Segmented object length mismatch");

    return {
      logicalBytes: directory.logicalBytes,
      recordBytes: directory.directoryBytes + directory.payloadBytes,
      cacheBytes: estimateBytes(directory),
      fields: directory.fields.map((f) => ({ ...f, offset: directory.directoryBytes + f.offset })),
    };
  },
  validateFieldResponse(
    this: RecordProjectionRead,
    response: StorageRangeObject | undefined | null,
    range: { offset: number; length: number },
    version: string,
  ) {
    if (
      !response ||
      response.offset !== range.offset ||
      response.data.byteLength !== range.length ||
      response.objectSize !== this.recordBytes ||
      response.version !== version
    )
      throw new Error("Invalid segmented field range response");

    return response;
  },
  decodeField(data: Uint8Array, field: RecordFieldRange) {
    assertDigest(data, field.digest);

    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
  },
});

export function createClassicRecords(
  references: ReturnType<typeof classicReferences>,
  format: "json" | "segmented" = "json",
): RecordStorageStrategy {
  return Object.freeze<RecordStorageStrategy>({
    async prepareDocument(
      document,
      _schema,
      _previous,
      limits,
      _resources,
      signal,
      policy,
      encoding,
    ) {
      signal?.throwIfAborted();

      if (policy !== undefined) throw new Error("CPSE does not admit binary record layouts");

      return encodeOwnedDocument(document, limits, encoding);
    },
    copyBytes: (bytes) => new Uint8Array(bytes),
    logicalBytes: (bytes) => bytes.byteLength,
    assertConversionSupported() {
      if (format !== "segmented")
        throw new Error("Record conversion requires the segmented writer encoding");
    },
    decode: decodeDocument,
    planWrite(bytes, document) {
      const extended = format === "segmented" && document;

      return {
        cacheKey: `${extended ? "segmented" : "json"}:${sha256(bytes)}`,
        ...(extended
          ? { workingBytes: bytes.byteLength * 8 + MAX_RECORD_DIRECTORY_BYTES * 4 }
          : {}),
        encode: () => (extended ? encodeSegmentedRecord(bytes) : bytes),
        reference: (data) => references.objectKey(data, extended),
      };
    },
    planRead(reference, documentLimit, storageLimit) {
      const ref = references.segmentedReference(reference);

      return {
        maxBytes: ref ? Math.min(ref.recordBytes, storageLimit) : documentLimit,
        ...(ref
          ? {
              projection: {
                range: { offset: 0, length: ref.directoryBytes },
                expectedDigest: ref.directoryDigest,
                recordBytes: ref.recordBytes,
                ...projectionMethods,
              },
            }
          : {}),
      };
    },
    verifyReference(reference, data) {
      if (Boolean(references.segmentedReference(reference)) !== isSegmentedRecord(data))
        throw new Error("Document encoding does not match immutable reference");
    },
  });
}
