import { randomUUID } from "node:crypto";
import { sha256, assertDigest } from "../../../../integrity/integrity.js";
import type { ReferenceCodec } from "../../../contracts/physical-codec.js";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function classicReferences(namespace: string, codec?: ReferenceCodec) {
  const manifestKey = `${namespace}/manifest`,
    statisticsKey = `${namespace}/statistics/catalog-v1`,
    objectPrefix = `${namespace}/objects/`,
    commitPrefix = `${namespace}/commits/`,
    indexNodePrefix = `${namespace}/indexes/nodes/`;

  const indexNodePattern = new RegExp(`^${escapeRegex(indexNodePrefix)}${UUID}-([a-f0-9]{64})$`);

  const objectPattern = new RegExp(
    `^${escapeRegex(objectPrefix)}(${UUID})(?:-([a-f0-9]{64})(?:~(.+))?)?$`,
  );

  const commitPattern = new RegExp(`^${escapeRegex(commitPrefix)}(${UUID})-([a-f0-9]{64})$`);

  return Object.freeze({
    encodeObjectReference(key: string) {
      return codec?.encode(key) ?? new TextEncoder().encode(key);
    },
    decodeObjectReference(bytes: Uint8Array) {
      return codec?.decode(bytes) ?? new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    },
    manifestKey,
    statisticsKey,
    objectPrefix,
    commitPrefix,
    indexNodePrefix,
    nodePrefix: indexNodePrefix,
    objectKey(data: Uint8Array, segmented = false): string {
      let key = `${objectPrefix}${randomUUID()}-${sha256(data)}`;

      if (segmented) {
        const suffix = codec?.createObjectSuffix?.(data);
        if (!suffix) throw new Error("Codec cannot create the requested object reference");
        key += `~${suffix}`;
      }
      return key;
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
      const metadata = codec?.parseObjectSuffix?.(match[3]);
      if (!metadata) throw new Error("Codec cannot parse object reference metadata");
      return {
        directoryBytes: metadata.metadataSize,
        recordBytes: metadata.serializedSize,
        directoryDigest: metadata.metadataDigest,
      };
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

      codec?.verifyObjectSuffix?.(match[3], data);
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
