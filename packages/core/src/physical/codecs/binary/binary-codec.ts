import type {
  DocumentRecord,
  CollectionDefinition,
} from "../../../catalog/collection-schema-model.js";
import type {
  PhysicalCodec,
  RecordCodec,
  RecordReadRepresentation,
  RecordEncodingRepresentation,
  MetadataFamily,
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
import { randomUUID } from "node:crypto";

const metadataFamilies: Readonly<Record<MetadataFamily, string>> = Object.freeze({
  migration: "DBX1",
  manifest: "DBH1",
  "control-head": "DBH1",
  commit: "DBC1",
  outcome: "DBO1",
  idempotency: "DBI1",
  sequences: "DBQ1",
  "index-policy": "DBT1",
  statistics: "DBS1",
  lock: "DBL1",
  lease: "DBE1",
});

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

function binaryReferenceSuffix(
  bytes: Uint8Array,
  representation?: RecordEncodingRepresentation,
): string | undefined {
  if (representation?.kind !== "layout-bound") return undefined;
  if (bytes.byteLength < 52 || new TextDecoder().decode(bytes.subarray(0, 4)) !== "DBF1")
    throw new Error("Binary layout reference does not name a DBF1 record");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    identity = Buffer.from(bytes.subarray(16, 48)).toString("hex"),
    metadataBytes = view.getUint32(12, true),
    recordBytes = view.getUint32(8, true);
  if (
    identity !== representation.layoutIdentity ||
    recordBytes !== bytes.byteLength ||
    metadataBytes !== representation.metadataBytes
  )
    throw new Error("Binary record contradicts its immutable layout reference");
  const metadataDigest = representation.metadataDigest ?? "-";
  if (
    metadataDigest !== "-" &&
    Buffer.from(digest(bytes.subarray(0, metadataBytes))).toString("hex") !== metadataDigest
  )
    throw new Error("Binary record metadata integrity check failed");
  return `binary~${identity}~${recordBytes}~${metadataBytes}~${metadataDigest}`;
}

function parseBinaryReferenceSuffix(suffix: string) {
  const match = /^binary~([a-f0-9]{64})~([1-9][0-9]{0,9})~([1-9][0-9]{0,9})~(-|[a-f0-9]{64})$/.exec(
    suffix,
  );
  if (!match) throw new Error("Invalid binary record reference metadata");
  const serializedSize = Number(match[2]),
    metadataSize = Number(match[3]),
    metadataDigest = match[4] === "-" ? undefined : match[4];
  if (
    !Number.isSafeInteger(serializedSize) ||
    !Number.isSafeInteger(metadataSize) ||
    metadataSize < 52 ||
    metadataSize > serializedSize ||
    serializedSize > MAX_BINARY_BYTES
  )
    throw new Error("Invalid binary record reference bounds");
  return {
    serializedSize,
    metadataSize,
    ...(metadataDigest ? { metadataDigest } : {}),
    ...(metadataDigest ? { range: { offset: 0, length: metadataSize } } : {}),
    representation: {
      kind: "layout-bound" as const,
      layoutIdentity: match[1]!,
      metadataBytes: metadataSize,
      ...(metadataDigest
        ? {
            metadataDigest,
            selectiveRead: {
              kind: "authenticated-directory" as const,
              offset: 0,
              length: metadataSize,
              digest: metadataDigest,
            },
          }
        : {}),
    },
  };
}

function verifyBinaryReferenceSuffix(suffix: string | undefined, bytes: Uint8Array): void {
  if (suffix === undefined) return;
  const reference = parseBinaryReferenceSuffix(suffix);
  if (
    bytes.byteLength !== reference.serializedSize ||
    bytes.byteLength < 52 ||
    new TextDecoder().decode(bytes.subarray(0, 4)) !== "DBF1"
  )
    throw new Error("Binary record reference size mismatch");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    Buffer.from(bytes.subarray(16, 48)).toString("hex") !==
      reference.representation.layoutIdentity ||
    view.getUint32(8, true) !== reference.serializedSize ||
    view.getUint32(12, true) !== reference.metadataSize
  )
    throw new Error("Binary record reference binding mismatch");
  if (
    reference.metadataDigest &&
    Buffer.from(digest(bytes.subarray(0, reference.metadataSize))).toString("hex") !==
      reference.metadataDigest
  )
    throw new Error("Binary record metadata integrity check failed");
}

export class BinaryCodec implements PhysicalCodec {
  public readonly id: string = "binary-v1";
  public readonly formatIdentity: string = "binary-v1";
  public readonly pages = adaptivePages;
  public readonly metadata = Object.freeze({
    maxBytes: MAX_BINARY_BYTES,
    encode(kind: MetadataFamily, value: unknown) {
      if (kind === "manifest") {
        const manifest = value as {
          format: 1;
          transactionId: string;
          commitHead: string | null;
          primaryRoot: string | null;
          indexRoots: ReadonlyMap<string, string | null>;
          catalog: ReadonlyMap<string, unknown>;
          physicalCodecIdentity?: string;
        };
        const persisted = {
          identity: "duraxis.stable.manifest",
          format: manifest.format,
          transactionId: manifest.transactionId,
          commitHead: manifest.commitHead,
          primaryRoot: manifest.primaryRoot,
          indexRoots: Object.fromEntries(
            [...manifest.indexRoots].sort(([a], [b]) => a.localeCompare(b)),
          ),
          catalog: Object.fromEntries([...manifest.catalog].sort(([a], [b]) => a.localeCompare(b))),
          ...(manifest.physicalCodecIdentity
            ? { codecIdentity: manifest.physicalCodecIdentity }
            : {}),
        };
        const head = {
          identity: "duraxis.stable.control",
          format: 1,
          controlRevision: randomUUID(),
          dataGeneration: manifest.transactionId || "initial",
          manifest: persisted,
          lockRoot: null,
          leaseRoot: null,
          fencingSequence: "0",
          outcomeRoot: null,
        };
        return frame("DBH1", encodeValue(metadataValue(head)));
      }
      const family = metadataFamilies[kind];
      return frame(family as Parameters<typeof frame>[0], encodeValue(metadataValue(value)));
    },
    decode(kind: MetadataFamily, bytes: Uint8Array) {
      const family = metadataFamilies[kind];
      const value = decodeValue(unframe(family as Parameters<typeof unframe>[0], bytes));
      if (kind === "manifest") {
        const head = value as { manifest?: Record<string, unknown> };
        return head.manifest;
      }
      return value;
    },
    validate(kind: MetadataFamily, bytes: Uint8Array) {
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
    objectSuffix: {
      kind: "supported" as const,
      create: binaryReferenceSuffix,
      parse: parseBinaryReferenceSuffix,
      verify: verifyBinaryReferenceSuffix,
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
    capabilities(representation, layout) {
      const compiled = layout as EntityLayout | undefined,
        supportsRanges =
          representation?.kind === "layout-bound" &&
          typeof representation.metadataDigest === "string";
      return {
        encode: { kind: "schema-dependent", layoutRequired: true },
        decode: {
          kind: "complete-record",
          layoutRequired: representation?.kind !== "self-describing",
        },
        fieldDecode: { kind: "whole-record-projection" },
        fieldRead: supportsRanges
          ? { kind: "storage-ranges", authentication: "per-field" }
          : { kind: "whole-record" },
        rewrite: { kind: "unsupported" },
        sizes: { serialized: true, logical: true },
      };
    },
    encode(value, schema, layout, limits?: Readonly<ResourceLimits>) {
      const logicalBytes = logicalValueBytes(value);
      if (limits && logicalBytes > limits.maxDocumentBytes)
        throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
      if (!layout) throw new TypeError("New BinaryCodec records require a compiled DBF1 layout");
      return encodeBinaryRecord(asLayout(layout, schema), value).bytes;
    },
    finalize(bytes) {
      return bytes;
    },
    finalizationWorkingBytes() {
      return 0;
    },
    encodeDetailed(value, schema, layout, limits, encoding) {
      if (layout) {
        const encoded = encodeBinaryRecord(asLayout(layout, schema), value);
        if (limits && logicalValueBytes(value) > limits.maxDocumentBytes)
          throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
        return {
          bytes: encoded.bytes,
          persistedBytes: encoded.bytes,
          preparedSize: encoded.bytes.byteLength,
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
            ...(encoded.reference.metadataDigest === undefined
              ? {}
              : {
                  selectiveRead: {
                    kind: "authenticated-directory" as const,
                    offset: 0,
                    length: encoded.reference.metadataBytes,
                    digest: encoded.reference.metadataDigest,
                  },
                }),
          },
        };
      }
      if (!layout) throw new TypeError("New BinaryCodec records require a compiled DBF1 layout");
      const encoded = encodeBinaryRecord(asLayout(layout, schema), value);
      if (limits && logicalValueBytes(value) > limits.maxDocumentBytes)
        throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
      return {
        bytes: encoded.bytes,
        persistedBytes: encoded.bytes,
        preparedSize: encoded.bytes.byteLength,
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
          ...(encoded.reference.metadataDigest === undefined
            ? {}
            : {
                selectiveRead: {
                  kind: "authenticated-directory" as const,
                  offset: 0,
                  length: encoded.reference.metadataBytes,
                  digest: encoded.reference.metadataDigest,
                },
              }),
        },
      };
    },
    decode(bytes, schema, layout, maxDocumentBytes, reference) {
      if (Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "DBO1")
        throw new Error("Legacy experimental DBO1 documents are unsupported by BinaryCodec");
      const compiled = asLayout(layout, schema);
      const value = decodeBinaryRecord(
        bytes,
        reference?.representation.kind === "layout-bound"
          ? {
              layout: reference.representation.layoutIdentity,
              recordBytes: reference.serializedSize,
              metadataBytes: reference.representation.metadataBytes,
              ...(reference.representation.metadataDigest === undefined
                ? {}
                : { metadataDigest: reference.representation.metadataDigest }),
              recordDigest: reference.integrity.digest,
            }
          : referenceFrom(bytes, compiled),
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
        return { kind: "complete-record" };
      const metadataDigest =
        reference.representation.selectiveRead?.digest ?? reference.representation.metadataDigest;
      if (!metadataDigest) return { kind: "complete-record" };
      if (!layout) throw new TypeError("Binary projection requires a compiled layout");
      const compiled = asLayout(layout),
        descriptor: BinaryRecordReference = {
          layout: reference.representation.layoutIdentity,
          recordBytes: reference.serializedSize,
          metadataBytes: reference.representation.metadataBytes,
          metadataDigest,
          recordDigest: reference.integrity.digest,
        };
      const plan = binaryRecordProjection(descriptor, new LayoutSnapshot([compiled]));
      return plan ? { kind: "authenticated-ranges", plan } : { kind: "complete-record" };
    },
    verifyReference(reference, bytes) {
      const magic = new TextDecoder().decode(bytes.subarray(0, 4));
      if (magic === "DBO1")
        throw new Error("Legacy experimental DBO1 documents are unsupported by BinaryCodec");
      if (magic !== "DBF1") throw new Error("Binary document representation mismatch");
      if (
        bytes.byteLength < 52 ||
        new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true) !==
          bytes.byteLength
      )
        throw new Error("Invalid binary record reference binding");
      if (typeof reference !== "string" && reference.representation.kind === "layout-bound") {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
          layoutIdentity = Buffer.from(bytes.subarray(16, 48)).toString("hex"),
          metadataBytes = view.getUint32(12, true);
        if (
          reference.serializedSize !== bytes.byteLength ||
          layoutIdentity !== reference.representation.layoutIdentity ||
          metadataBytes !== reference.representation.metadataBytes ||
          Buffer.from(digest(bytes)).toString("hex") !== reference.integrity.digest ||
          (reference.representation.metadataDigest !== undefined &&
            Buffer.from(digest(bytes.subarray(0, metadataBytes))).toString("hex") !==
              reference.representation.metadataDigest)
        )
          throw new Error("Binary record contradicts its authenticated reference");
      }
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

function metadataValue(value: unknown): unknown {
  if (value instanceof Map)
    return Object.fromEntries([...value].map(([key, entry]) => [key, metadataValue(entry)]));
  if (Array.isArray(value)) return value.map(metadataValue);
  if (!value || typeof value !== "object" || ArrayBuffer.isView(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => [key, metadataValue(entry)]),
  );
}
