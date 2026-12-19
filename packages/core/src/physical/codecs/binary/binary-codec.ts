import type {
  DocumentRecord,
  CollectionDefinition,
} from "../../../catalog/collection-schema-model.js";
import type {
  PhysicalCodec,
  RecordCodec,
  RecordReadRepresentation,
} from "../../contracts/physical-codec.js";
import type { EntityLayout } from "./layout-format.js";
import {
  compileLayout,
  decodeLayout,
  encodeLayout,
  layoutIdentity,
  LayoutSnapshot,
} from "./layout-format.js";
import {
  binaryRecordProjection,
  decodeBinaryRecord,
  encodeBinaryRecord,
  type BinaryRecordReference,
} from "./record-format.js";
import { digest, frame, unframe, MAX_BINARY_BYTES } from "./binary-format.js";
import { adaptivePages } from "./page-format.js";
import { binaryReferenceFormat } from "./reference-format.js";
import { decodeValue, encodeValue, logicalValueBytes } from "./value-format.js";
import {
  ResourceExhaustedError,
  type ResourceLimits,
} from "../../../resources/resource-manager.js";

function asLayout(layout: unknown, schema?: CollectionDefinition): EntityLayout {
  if (layout && typeof layout === "object" && "entity" in layout) return layout as EntityLayout;
  if (!schema) throw new TypeError("Binary record codec requires a compiled layout or schema");
  return compileLayout(schema);
}

function referenceFrom(bytes: Uint8Array, layout: EntityLayout): BinaryRecordReference {
  if (bytes.byteLength < 52 || new TextDecoder().decode(bytes.subarray(0, 4)) !== "DBF1")
    throw new Error("Invalid binary record header");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const identity = Buffer.from(bytes.subarray(16, 48)).toString("hex");
  if (identity !== layoutIdentity(layout))
    throw new Error("Binary record layout identity mismatch");
  const metadataBytes = view.getUint32(12, true),
    recordBytes = view.getUint32(8, true);
  if (recordBytes !== bytes.byteLength || metadataBytes < 52 || metadataBytes > recordBytes)
    throw new Error("Invalid binary record lengths");
  return {
    layout: identity,
    recordBytes,
    metadataBytes,
    ...(layout.groupFields
      ? { metadataDigest: Buffer.from(digest(bytes.subarray(0, metadataBytes))).toString("hex") }
      : {}),
    recordDigest: Buffer.from(digest(bytes)).toString("hex"),
  };
}

export class BinaryCodec implements PhysicalCodec {
  public readonly id = "binary-v1";
  public readonly pages = adaptivePages;
  public readonly metadata = Object.freeze({
    maxBytes: MAX_BINARY_BYTES,
    encode(kind: string, value: unknown) {
      const family =
        (
          {
            migration: "DBX1",
            "control-head": "DBH1",
            commit: "DBC1",
            outcome: "DBO1",
            idempotency: "DBI1",
            sequences: "DBQ1",
            "index-policy": "DBT1",
            statistics: "DBS1",
            lock: "DBL1",
            lease: "DBE1",
          } as Record<string, string>
        )[kind] ?? "DBM1";
      return frame(family as Parameters<typeof frame>[0], encodeValue(value));
    },
    decode(kind: string, bytes: Uint8Array) {
      const family =
        (
          {
            migration: "DBX1",
            "control-head": "DBH1",
            commit: "DBC1",
            outcome: "DBO1",
            idempotency: "DBI1",
            sequences: "DBQ1",
            "index-policy": "DBT1",
            statistics: "DBS1",
            lock: "DBL1",
            lease: "DBE1",
          } as Record<string, string>
        )[kind] ?? "DBM1";
      return decodeValue(unframe(family as Parameters<typeof unframe>[0], bytes));
    },
    validate(kind: string, bytes: Uint8Array) {
      this.decode(kind, bytes);
    },
  });
  public readonly references = Object.freeze({
    encode(value: string, context?: { readonly prefix?: string }) {
      if (!context?.prefix) return new TextEncoder().encode(value);
      if (!value.startsWith(context.prefix)) throw new Error("Foreign binary physical reference");
      const token = value.slice(context.prefix.length),
        bytes = Buffer.from(token, "base64url");
      if (!token || bytes.toString("base64url") !== token)
        throw new Error("Invalid binary physical reference");
      return Uint8Array.from(bytes);
    },
    decode(bytes: Uint8Array, context?: { readonly prefix?: string }) {
      if (!context?.prefix) return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return context.prefix + Buffer.from(bytes).toString("base64url");
    },
    validate(value: string) {
      if (!value || value.includes("\0")) throw new Error("Invalid physical reference");
    },
    ...binaryReferenceFormat,
  });
  public readonly layouts = Object.freeze({
    compile: compileLayout,
    encode: (layout: unknown) => encodeLayout(layout as EntityLayout),
    decode: decodeLayout,
    identity: (layout: unknown) => layoutIdentity(layout as EntityLayout),
    describe(layout: unknown) {
      const compiled = layout as EntityLayout;
      return { entity: compiled.entity, recordPolicy: compiled.recordPolicy };
    },
    isCompatible(layout: unknown, schema: CollectionDefinition) {
      const compiled = layout as EntityLayout;
      return (
        compiled.entity === schema.name &&
        compiled.allowAdditionalFields === schema.allowAdditionalFields &&
        Object.entries(schema.fields ?? {}).length === compiled.fields.length &&
        Object.entries(schema.fields ?? {}).every(([name, rule]) =>
          compiled.fields.some(
            (field) =>
              field.name === name &&
              field.type === rule.type &&
              field.nullable === (rule.nullable === true),
          ),
        )
      );
    },
  });
  public readonly records: RecordCodec = Object.freeze<RecordCodec>({
    capabilities(layout) {
      const compiled = layout as EntityLayout | undefined;
      return {
        encode: compiled
          ? { kind: "schema-dependent", layoutRequired: true }
          : { kind: "schema-independent" },
        decode: { kind: "complete-record", layoutRequired: Boolean(compiled) },
        fieldDecode: { kind: "whole-record-projection" },
        fieldRead: compiled
          ? { kind: "storage-ranges", authentication: "per-field" }
          : { kind: "whole-record" },
        sizes: { serialized: true, logical: true },
      };
    },
    encode(value, schema, layout, limits?: Readonly<ResourceLimits>) {
      const logicalBytes = logicalValueBytes(value);
      if (limits && logicalBytes > limits.maxDocumentBytes)
        throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
      return layout
        ? encodeBinaryRecord(asLayout(layout, schema), value).bytes
        : frame("DBO1", encodeValue(value));
    },
    finalize(bytes) {
      return bytes;
    },
    encodeDetailed(value, schema, layout) {
      if (layout) {
        const encoded = encodeBinaryRecord(asLayout(layout, schema), value);
        return {
          bytes: encoded.bytes,
          serializedSize: encoded.reference.recordBytes,
          logicalSize: logicalValueBytes(value),
          integrity: { algorithm: "sha-256", digest: encoded.reference.recordDigest },
          representation: {
            kind: "layout-bound",
            layoutIdentity: encoded.reference.layout,
            metadataBytes: encoded.reference.metadataBytes,
            ...(encoded.reference.metadataDigest === undefined
              ? {}
              : { metadataDigest: encoded.reference.metadataDigest }),
          },
        };
      }
      const bytes = frame("DBO1", encodeValue(value));
      return {
        bytes,
        serializedSize: bytes.byteLength,
        logicalSize: logicalValueBytes(value),
        integrity: { algorithm: "sha-256", digest: Buffer.from(digest(bytes)).toString("hex") },
        representation: { kind: "self-describing" },
      };
    },
    decode(bytes, schema, layout, maxDocumentBytes) {
      if (Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "DBO1") {
        const value = decodeValue(unframe("DBO1", bytes));
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("Invalid binary document");
        if (logicalValueBytes(value) > (maxDocumentBytes ?? Infinity))
          throw new ResourceExhaustedError("documentBytes", maxDocumentBytes!);
        return value as DocumentRecord;
      }
      const compiled = asLayout(layout, schema);
      const value = decodeBinaryRecord(
        bytes,
        referenceFrom(bytes, compiled),
        new LayoutSnapshot([compiled]),
      );
      if (logicalValueBytes(value) > (maxDocumentBytes ?? Infinity))
        throw new ResourceExhaustedError("documentBytes", maxDocumentBytes!);
      return value;
    },
    serializedSize(value, schema, layout) {
      return this.encode(value, schema, layout).byteLength;
    },
    logicalSize(value) {
      return logicalValueBytes(value);
    },
    planStorageRead(reference: string | RecordReadRepresentation, layout) {
      if (typeof reference === "string" || reference.representation.kind !== "layout-bound")
        return undefined;
      if (!layout) throw new TypeError("Binary projection requires a compiled layout");
      const compiled = asLayout(layout),
        descriptor: BinaryRecordReference = {
          layout: reference.representation.layoutIdentity,
          recordBytes: reference.serializedSize,
          metadataBytes: reference.representation.metadataBytes,
          ...(reference.representation.metadataDigest === undefined
            ? {}
            : { metadataDigest: reference.representation.metadataDigest }),
          recordDigest: reference.integrity.digest,
        };
      return binaryRecordProjection(descriptor, new LayoutSnapshot([compiled]));
    },
    decodeFields(bytes, fields, schema, layout) {
      const decoded = this.decode(bytes, schema, layout);
      return new Map(
        fields
          .filter((field) => Object.hasOwn(decoded, field))
          .map((field) => [field, decoded[field]]),
      );
    },
  });
}
