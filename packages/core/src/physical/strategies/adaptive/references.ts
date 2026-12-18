import { randomUUID } from "node:crypto";
import { storageNamespace } from "../../../security/storage-namespace.js";
import type { PhysicalReferenceStrategy } from "../../contracts/physical-reference-strategy.js";
import type { BinaryRecordReference } from "./records.js";
import { decodeLayout } from "./layout.js";
import { encodePagePolicy, decodePagePolicy, POLICY_BYTES } from "./page-policy.js";
import { BinaryReader, BinaryWriter, authenticate, bounded, digest } from "./binary.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function uuidBytes(id: string): Uint8Array {
  if (!UUID.test(id)) throw new Error("Invalid APSE transaction ID");
  return Buffer.from(id.replaceAll("-", ""), "hex");
}

function uuidString(bytes: Uint8Array): string {
  const hex = Buffer.from(bytes).toString("hex");
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

  uuidBytes(id);

  return id;
}

function hexDigest(value: string): Uint8Array {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid APSE reference digest");
  return Buffer.from(value, "hex");
}

function token(key: string, prefix: string, lengths: readonly number[]): Uint8Array {
  if (!key.startsWith(prefix)) throw new Error("Foreign APSE reference");

  const value = key.slice(prefix.length);

  if (value.length > 180 || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new Error("Invalid APSE reference");

  const bytes = Buffer.from(value, "base64url");

  if (!lengths.includes(bytes.length) || bytes.toString("base64url") !== value)
    throw new Error("Noncanonical APSE reference");

  return bytes;
}

export function createAdaptiveReferences(namespace: string) {
  storageNamespace(namespace);

  const root = `${namespace}/adaptive/v1/`,
    objectPrefix = `${root}objects/`,
    commitPrefix = `${root}commits/`,
    indexNodePrefix = `${root}indexes/nodes/`,
    layoutPrefix = `${root}layouts/`;

  function object(key: string) {
    const data = token(key, objectPrefix, [49, 89, 121]);

    const reader = new BinaryReader(data),
      mode = reader.u8();

    if (mode > 2 || data.length !== [49, 89, 121][mode])
      throw new Error("Invalid APSE object reference kind");

    uuidString(reader.bytes(16));

    const recordDigest = Buffer.from(reader.bytes(32)).toString("hex");

    if (!mode) {
      reader.end();
      return { recordDigest };
    }

    const layout = Buffer.from(reader.bytes(32)).toString("hex"),
      recordBytes = bounded(reader.u32()),
      metadataBytes = bounded(reader.u32(), 256 * 1024);

    if (metadataBytes < 52 || metadataBytes > recordBytes)
      throw new Error("Invalid APSE record reference lengths");

    const metadataDigest = mode === 2 ? Buffer.from(reader.bytes(32)).toString("hex") : undefined;

    reader.end();

    return {
      recordDigest,
      layout,
      recordBytes,
      metadataBytes,
      ...(metadataDigest ? { metadataDigest } : {}),
    };
  }

  const references: PhysicalReferenceStrategy & {
    recordKey(bytes: Uint8Array, reference: BinaryRecordReference): string;
    recordReference(key: string): BinaryRecordReference | undefined;
    layoutKey(identity: string): string;
    validateLayoutKey(key: string): string;
  } = {
    auxiliaryPrefixes: Object.freeze([layoutPrefix]),
    validateAuxiliary(key) {
      this.validateLayoutKey(key);
    },
    verifyAuxiliary(key, bytes) {
      authenticate(bytes, Buffer.from(this.validateLayoutKey(key), "hex"));
      decodeLayout(bytes);
    },
    encodeObjectReference(key) {
      object(key);

      return token(key, objectPrefix, [49, 89, 121]);
    },
    decodeObjectReference(bytes) {
      const key = objectPrefix + Buffer.from(bytes).toString("base64url");

      object(key);

      return key;
    },
    manifestKey: `${namespace}/manifest`,
    statisticsKey: `${root}statistics`,
    objectPrefix,
    commitPrefix,
    indexNodePrefix,
    nodePrefix: indexNodePrefix,
    objectKey(bytes) {
      const writer = new BinaryWriter(49);

      writer.u8(0);
      writer.bytes(uuidBytes(randomUUID()));
      writer.bytes(digest(bytes));

      return objectPrefix + Buffer.from(writer.finish()).toString("base64url");
    },
    recordKey(bytes, reference) {
      bounded(bytes.length);

      if (reference.recordBytes !== bytes.length)
        throw new Error("APSE record reference size mismatch");

      authenticate(bytes, hexDigest(reference.recordDigest));

      if (reference.metadataBytes < 52 || reference.metadataBytes > bytes.length)
        throw new Error("Invalid APSE record metadata size");

      const header = new BinaryReader(bytes.subarray(0, 52));

      if (
        !Buffer.from(header.bytes(4)).equals(Buffer.from("DBF1")) ||
        header.u16() !== 1 ||
        header.u16() > 1 ||
        header.u32() !== bytes.length ||
        header.u32() !== reference.metadataBytes ||
        !Buffer.from(header.bytes(32)).equals(hexDigest(reference.layout))
      )
        throw new Error("APSE record reference/header mismatch");

      if (reference.metadataDigest)
        authenticate(
          bytes.subarray(0, reference.metadataBytes),
          hexDigest(reference.metadataDigest),
        );

      const writer = new BinaryWriter(reference.metadataDigest ? 121 : 89);

      writer.u8(reference.metadataDigest ? 2 : 1);

      writer.bytes(uuidBytes(randomUUID()));
      writer.bytes(hexDigest(reference.recordDigest));
      writer.bytes(hexDigest(reference.layout));

      writer.u32(reference.recordBytes);
      writer.u32(reference.metadataBytes);

      if (reference.metadataDigest) writer.bytes(hexDigest(reference.metadataDigest));

      return objectPrefix + Buffer.from(writer.finish()).toString("base64url");
    },
    recordReference(key) {
      const value = object(key);
      return "layout" in value ? value : undefined;
    },
    validateObjectKey(key) {
      object(key);
    },
    verifyObject(key, bytes) {
      const value = object(key);

      authenticate(bytes, hexDigest(value.recordDigest));

      if ("layout" in value) {
        if (value.recordBytes !== bytes.length)
          throw new Error("APSE object reference size mismatch");

        if (value.metadataDigest)
          authenticate(bytes.subarray(0, value.metadataBytes), hexDigest(value.metadataDigest));
      }
    },
    commitKey(id, bytes) {
      return commitPrefix + Buffer.concat([uuidBytes(id), digest(bytes)]).toString("base64url");
    },
    validateCommitKey(key) {
      const bytes = token(key, commitPrefix, [48]);
      uuidString(bytes.subarray(0, 16));
    },
    verifyCommit(key, bytes) {
      const data = token(key, commitPrefix, [48]);
      uuidString(data.subarray(0, 16));
      authenticate(bytes, data.subarray(16));
    },
    validateIndexNodeKey(key) {
      const data = token(key, indexNodePrefix, [48 + POLICY_BYTES]);
      uuidString(data.subarray(0, 16));
      decodePagePolicy(data.subarray(48));
    },
    validateNodeReference(key) {
      this.validateIndexNodeKey(key);
    },
    nodeDigest(key) {
      this.validateIndexNodeKey(key);
      return Buffer.from(
        token(key, indexNodePrefix, [48 + POLICY_BYTES]).subarray(16, 48),
      ).toString("hex");
    },
    nodeReference(bytes, policy) {
      return (
        indexNodePrefix +
        Buffer.concat([
          uuidBytes(randomUUID()),
          digest(bytes),
          encodePagePolicy({
            maxKeys: policy?.maxKeys ?? 4096,
            maxNodeBytes: policy?.maxNodeBytes ?? 65536,
            leafBytes: policy?.leafBytes,
            internalBytes: policy?.internalBytes,
            targetOccupancy: policy?.targetOccupancy,
          }),
        ]).toString("base64url")
      );
    },
    layoutKey(identity) {
      return layoutPrefix + Buffer.from(hexDigest(identity)).toString("base64url");
    },
    validateLayoutKey(key) {
      const value = key.slice(layoutPrefix.length);

      if (!key.startsWith(layoutPrefix) || !/^[A-Za-z0-9_-]{43}$/.test(value))
        throw new Error("Foreign APSE layout reference");

      const bytes = Buffer.from(value, "base64url");

      if (bytes.length !== 32 || bytes.toString("base64url") !== value)
        throw new Error("Invalid APSE layout reference");

      return bytes.toString("hex");
    },
  };

  return Object.freeze(references);
}
