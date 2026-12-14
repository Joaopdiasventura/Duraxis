import type { DocumentRecord } from "../../catalog/collection-schema-model.js";
import type { StorageRangeObject } from "@duraxis/storage";
import type { RecordWriterFormat } from "../../catalog/record-format.js";

export interface RecordWritePlan {
  readonly cacheKey: string;
  readonly workingBytes?: number;
  encode(): Uint8Array;
  reference(bytes: Uint8Array): string;
}

export interface RecordFieldRange {
  readonly field: string;
  readonly offset: number;
  readonly length: number;
  readonly digest: string;
}

export interface RecordProjection {
  readonly logicalBytes: number;
  readonly recordBytes: number;
  readonly fields: readonly RecordFieldRange[];
  readonly cacheBytes: number;
}

export interface RecordProjectionRead {
  readonly range: { readonly offset: number; readonly length: number };
  readonly expectedDigest: string;
  readonly recordBytes: number;
  workingBytes(cached: boolean): number;
  decodeMetadata(response: StorageRangeObject): RecordProjection;
  validateFieldResponse(
    response: StorageRangeObject | undefined | null,
    range: { offset: number; length: number },
    version: string,
  ): StorageRangeObject;
  decodeField(bytes: Uint8Array, field: RecordFieldRange): unknown;
}

export interface RecordReadPlan {
  readonly maxBytes: number;
  readonly projection?: RecordProjectionRead;
}

export interface RecordStorageStrategy {
  decode(bytes: Uint8Array, maxBytes?: number): DocumentRecord;
  planWrite(bytes: Uint8Array, format: RecordWriterFormat, document: boolean): RecordWritePlan;
  planRead(reference: string, documentLimit: number, storageLimit: number): RecordReadPlan;
  verifyReference(reference: string, bytes: Uint8Array): void;
}
