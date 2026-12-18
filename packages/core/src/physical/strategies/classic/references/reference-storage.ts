import { randomUUID } from "node:crypto";
import { sha256, assertDigest } from "../../../../integrity/integrity.js";
import {
  isSegmentedRecord,
  decodeRecordDirectory,
  MAX_RECORD_DIRECTORY_BYTES,
  RECORD_HEADER_BYTES,
} from "../records/segmented-record.js";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function classicReferences(namespace: string) {
  const manifestKey = `${namespace}/manifest`,
    statisticsKey = `${namespace}/statistics/catalog-v1`,
    objectPrefix = `${namespace}/objects/`,
    commitPrefix = `${namespace}/commits/`,
    indexNodePrefix = `${namespace}/indexes/nodes/`;

  const indexNodePattern = new RegExp(`^${escapeRegex(indexNodePrefix)}${UUID}-([a-f0-9]{64})$`);

  const objectPattern = new RegExp(
    `^${escapeRegex(objectPrefix)}(${UUID})(?:-([a-f0-9]{64})(?:~([1-9][0-9]{0,5})~([1-9][0-9]{0,9})~([a-f0-9]{64}))?)?$`,
  );

  const commitPattern = new RegExp(`^${escapeRegex(commitPrefix)}(${UUID})-([a-f0-9]{64})$`);

  return Object.freeze({
    encodeObjectReference(key: string) {
      return new TextEncoder().encode(key);
    },
    decodeObjectReference(bytes: Uint8Array) {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    },
    manifestKey,
    statisticsKey,
    objectPrefix,
    commitPrefix,
    indexNodePrefix,
    nodePrefix: indexNodePrefix,
    objectKey(data: Uint8Array, segmented = false): string {
      const key = `${objectPrefix}${randomUUID()}-${sha256(data)}`;

      if (!segmented) return key;

      if (!isSegmentedRecord(data)) throw new Error("Invalid segmented object encoding");

      const length = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
        8,
        false,
      );

      decodeRecordDirectory(data.subarray(0, length));

      return `${key}~${length}~${data.byteLength}~${sha256(data.subarray(0, length))}`;
    },

    segmentedReference(key: string):
      | {
          readonly directoryBytes: number;
          readonly recordBytes: number;
          readonly directoryDigest: string;
        }
      | undefined {
      const match = objectPattern.exec(key);

      if (!match) throw new Error("Invalid or foreign Duraxis object reference");
      if (!match[3]) return undefined;

      const directoryBytes = Number(match[3]);

      if (directoryBytes < RECORD_HEADER_BYTES || directoryBytes > MAX_RECORD_DIRECTORY_BYTES)
        throw new Error("Invalid segmented reference directory size");

      const recordBytes = Number(match[4]);

      if (!Number.isSafeInteger(recordBytes) || recordBytes < directoryBytes)
        throw new Error("Invalid segmented reference record size");

      return { directoryBytes, recordBytes, directoryDigest: match[5]! };
    },

    commitKey(id: string, data: Uint8Array): string {
      if (!new RegExp(`^${UUID}$`).test(id)) throw new Error("Invalid transaction ID");
      return `${commitPrefix}` + `${id}-${sha256(data)}`;
    },

    validateObjectKey(key: string): void {
      this.segmentedReference(key);
    },

    validateCommitKey(key: string): void {
      if (!commitPattern.test(key)) throw new Error("Invalid or foreign Duraxis commit reference");
    },

    verifyObject(key: string, data: Uint8Array): void {
      const match = objectPattern.exec(key);

      if (!match) throw new Error("Invalid or foreign Duraxis object reference");

      if (match[2])
        try {
          assertDigest(data, match[2]);
        } catch {
          throw new Error(`Duraxis object integrity check failed: ${key}`);
        }

      if (match[3]) {
        const reference = this.segmentedReference(key)!;

        if (data.byteLength !== reference.recordBytes)
          throw new Error("Segmented reference record size mismatch");

        assertDigest(data.subarray(0, reference.directoryBytes), reference.directoryDigest);

        const directory = decodeRecordDirectory(data.subarray(0, reference.directoryBytes));

        if (data.byteLength !== directory.directoryBytes + directory.payloadBytes)
          throw new Error("Segmented record size mismatch");
      }
    },

    verifyCommit(key: string, data: Uint8Array): void {
      const match = commitPattern.exec(key);

      if (!match) throw new Error("Invalid or foreign Duraxis commit reference");

      assertDigest(data, match[2]);
    },

    validateIndexNodeKey(key: string): void {
      if (!indexNodePattern.test(key))
        throw new Error("Invalid or foreign Duraxis index node reference");
    },

    validateNodeReference(ref: string): void {
      if (!indexNodePattern.test(ref)) throw new Error("Invalid or foreign B+tree node reference");
    },

    nodeDigest(ref: string): string {
      return indexNodePattern.exec(ref)![1]!;
    },

    nodeReference(bytes: Uint8Array): string {
      return `${indexNodePrefix}${randomUUID()}-${sha256(bytes)}`;
    },
  });
}
