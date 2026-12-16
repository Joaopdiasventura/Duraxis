import { types } from "node:util";
import type { DocumentRecord } from "../../../catalog/collection-schema-model.js";
import type { RecordProjectionRead } from "../../contracts/record-storage-strategy.js";
import {
  BinaryReader,
  BinaryWriter,
  authenticate,
  bounded,
  digest,
  MAX_BINARY_ITEMS,
} from "./binary.js";
import { type EntityLayout, type LayoutField, LayoutSnapshot, layoutIdentity } from "./layout.js";
import { decodeValue, encodeValue, logicalValueBytes, type ValueDecodeBudget } from "./values.js";

const HEADER_BYTES = 68,
  ENTRY_BYTES = 40,
  MAX_METADATA_BYTES = 256 * 1024;

const EMPTY_DIGEST = new Uint8Array(32);

export interface BinaryRecordReference {
  readonly layout: string;
  readonly recordBytes: number;
  readonly metadataBytes: number;
  readonly metadataDigest: string;
  readonly recordDigest: string;
}

interface Entry {
  readonly offset: number;
  readonly length: number;
  readonly digest: Uint8Array;
}

interface Directory {
  readonly layout: EntityLayout;
  readonly logicalBytes: number;
  readonly states: readonly number[];
  readonly entries: readonly Entry[];
}

function fromDigest(value: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid APSE trusted digest");
  return Buffer.from(value, "hex");
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function fixedWidth(field: LayoutField): number {
  return field.type === "number" ? 8 : field.type === "boolean" ? 1 : 0;
}

function encodeField(field: LayoutField, value: unknown): Uint8Array {
  if (field.type === "number") {
    if (typeof value !== "number") throw new Error("APSE field type mismatch");

    const w = new BinaryWriter(8);

    w.f64(value);

    return w.finish();
  }

  if (field.type === "boolean") {
    if (typeof value !== "boolean") throw new Error("APSE field type mismatch");
    return Uint8Array.of(Number(value));
  }

  if ((field.type === "string" || field.type === "date") && typeof value !== "string")
    throw new Error("APSE requires normalized string/date fields");

  return encodeValue(value);
}

function decodeField(field: LayoutField, bytes: Uint8Array, budget?: ValueDecodeBudget): unknown {
  if (budget && fixedWidth(field)) bounded(--budget.remaining, MAX_BINARY_ITEMS);

  const reader = new BinaryReader(bytes);

  if (field.type === "number") {
    const value = reader.f64();
    reader.end();
    return value;
  }

  if (field.type === "boolean") {
    const value = reader.u8();
    reader.end();

    if (value > 1) throw new Error("Invalid APSE boolean");

    return value === 1;
  }

  const value = decodeValue(bytes, budget);

  if ((field.type === "string" || field.type === "date") && typeof value !== "string")
    throw new Error("Invalid APSE string/date field");

  return value;
}

export function encodeBinaryRecord(
  layout: EntityLayout,
  document: DocumentRecord,
): { readonly bytes: Uint8Array; readonly reference: BinaryRecordReference } {
  const logicalBytes = logicalValueBytes(document);

  if (
    !document ||
    types.isProxy(document) ||
    (Object.getPrototypeOf(document) !== Object.prototype &&
      Object.getPrototypeOf(document) !== null) ||
    Object.getOwnPropertySymbols(document).length
  )
    throw new Error("Invalid APSE document");

  const keys = Object.keys(document);

  bounded(keys.length, 4096);

  for (const key of keys)
    if (!("value" in Object.getOwnPropertyDescriptor(document, key)!))
      throw new Error("APSE document accessor");

  const known = new Set(layout.fields.map((field) => field.name));
  const extras: DocumentRecord = {};

  for (const name of keys)
    if (!known.has(name)) {
      if (!layout.allowAdditionalFields) throw new Error("APSE additional field is not allowed");
      Object.defineProperty(extras, name, { value: document[name], enumerable: true });
    }

  const states = layout.fields.map((field) =>
    !Object.hasOwn(document, field.name) ? 0 : document[field.name] === null ? 1 : 2,
  );

  const payloads = layout.fields.map((field, i) => {
    if (states[i] === 1 && !field.nullable) throw new Error("APSE nonnullable field");
    return states[i] === 2 ? encodeField(field, document[field.name]) : new Uint8Array();
  });

  const additional = encodeValue(extras);

  const metadataBytes = bounded(
    HEADER_BYTES + Math.ceil(layout.fields.length / 4) + ENTRY_BYTES * (layout.fields.length + 1),
    MAX_METADATA_BYTES,
  );

  const fixed = new Uint8Array(layout.fixedBytes);
  const entries: Entry[] = [];

  let offset = metadataBytes + fixed.length;

  for (let i = 0; i < layout.fields.length; i++) {
    const field = layout.fields[i]!,
      payload = payloads[i]!;

    if (states[i] !== 2) entries.push({ offset: 0, length: 0, digest: EMPTY_DIGEST });
    else if (fixedWidth(field)) {
      fixed.set(payload, field.fixedOffset!);
      entries.push({
        offset: metadataBytes + field.fixedOffset!,
        length: payload.length,
        digest: digest(payload),
      });
    } else {
      entries.push({ offset, length: payload.length, digest: digest(payload) });
      offset = bounded(offset + payload.length);
    }
  }

  entries.push({ offset, length: additional.length, digest: digest(additional) });

  const recordBytes = bounded(offset + additional.length);
  const metadata = new BinaryWriter(metadataBytes);

  metadata.bytes(Buffer.from("DBF1"));
  metadata.u16(1);
  metadata.u16(0);
  metadata.u32(recordBytes);
  metadata.u32(metadataBytes);

  metadata.bytes(fromDigest(layoutIdentity(layout)));

  metadata.u32(layout.revision);
  metadata.u32(layout.fields.length);
  metadata.u32(layout.fixedBytes);
  metadata.u32(layout.variableSlots);
  metadata.u32(logicalBytes);

  for (let i = 0; i < states.length; i += 4) {
    let byte = 0;
    for (let j = 0; j < 4; j++) byte |= (states[i + j] ?? 0) << (j * 2);
    metadata.u8(byte);
  }

  for (const entry of entries) {
    metadata.u32(entry.offset);
    metadata.u32(entry.length);
    metadata.bytes(entry.digest);
  }

  const directory = metadata.finish();
  const writer = new BinaryWriter(recordBytes);

  writer.bytes(directory);
  writer.bytes(fixed);

  for (let i = 0; i < layout.fields.length; i++)
    if (!fixedWidth(layout.fields[i]!)) writer.bytes(payloads[i]!);

  writer.bytes(additional);

  const bytes = writer.finish();

  return {
    bytes,
    reference: Object.freeze({
      layout: layoutIdentity(layout),
      recordBytes,
      metadataBytes,
      metadataDigest: hex(digest(directory)),
      recordDigest: hex(digest(bytes)),
    }),
  };
}

function directory(
  bytes: Uint8Array,
  reference: BinaryRecordReference,
  snapshot: LayoutSnapshot,
): Directory {
  bounded(reference.recordBytes);
  bounded(reference.metadataBytes, MAX_METADATA_BYTES);

  if (reference.metadataBytes > reference.recordBytes || bytes.length !== reference.metadataBytes)
    throw new Error("Invalid APSE directory length");

  authenticate(bytes, fromDigest(reference.metadataDigest));

  const layout = snapshot.resolve(reference.layout),
    reader = new BinaryReader(bytes, MAX_METADATA_BYTES);

  if (
    !Buffer.from(reader.bytes(4)).equals(Buffer.from("DBF1")) ||
    reader.u16() !== 1 ||
    reader.u16() !== 0 ||
    reader.u32() !== reference.recordBytes ||
    reader.u32() !== reference.metadataBytes ||
    hex(reader.bytes(32)) !== reference.layout ||
    reader.u32() !== layout.revision ||
    reader.u32() !== layout.fields.length ||
    reader.u32() !== layout.fixedBytes ||
    reader.u32() !== layout.variableSlots
  )
    throw new Error("Invalid APSE record header/layout");

  const logicalBytes = bounded(reader.u32());

  if (logicalBytes < 2) throw new Error("Invalid APSE logical document size");

  const states: number[] = [];

  for (let i = 0; i < layout.fields.length; i += 4) {
    const packed = reader.u8();

    for (let j = 0; j < 4; j++) {
      const state = (packed >> (j * 2)) & 3;

      if (i + j >= layout.fields.length) {
        if (state) throw new Error("Invalid APSE bitmap padding");
      } else {
        if (state === 3 || (state === 1 && !layout.fields[i + j]!.nullable))
          throw new Error("Invalid APSE presence state");

        states.push(state);
      }
    }
  }

  const entries: Entry[] = [];
  let nextVariable = bounded(reference.metadataBytes + layout.fixedBytes);

  for (let i = 0; i <= layout.fields.length; i++) {
    const offset = reader.u32(),
      length = reader.u32(),
      hash = reader.bytes(32);

    if (length > reference.recordBytes || offset > reference.recordBytes - length)
      throw new Error("APSE field range overflow");

    const field = layout.fields[i];

    if (field && states[i] !== 2) {
      if (offset || length || hash.some((byte) => byte !== 0))
        throw new Error("Invalid APSE absent field directory");
    } else if (field && fixedWidth(field)) {
      if (offset !== reference.metadataBytes + field.fixedOffset! || length !== fixedWidth(field))
        throw new Error("Invalid APSE fixed field range");
    } else {
      if (offset !== nextVariable || !length) throw new Error("Invalid APSE variable field range");
      nextVariable += length;
    }

    entries.push({ offset, length, digest: hash.slice() });
  }

  if (nextVariable !== reference.recordBytes) throw new Error("Invalid APSE payload coverage");

  reader.end();

  return { layout, logicalBytes, states, entries };
}

export function decodeBinaryRecord(
  bytes: Uint8Array,
  reference: BinaryRecordReference,
  snapshot: LayoutSnapshot,
): DocumentRecord {
  bounded(bytes.length);

  if (bytes.length !== reference.recordBytes) throw new Error("APSE record length mismatch");

  authenticate(bytes, fromDigest(reference.recordDigest));

  const parsed = directory(bytes.subarray(0, reference.metadataBytes), reference, snapshot),
    document: DocumentRecord = {};

  const budget = { remaining: MAX_BINARY_ITEMS };

  for (let i = 0; i < parsed.layout.fields.length; i++) {
    const field = parsed.layout.fields[i]!,
      entry = parsed.entries[i]!,
      state = parsed.states[i];

    if (state === 0 || state === 1) {
      if (state === 1) bounded(--budget.remaining, MAX_BINARY_ITEMS);
      if (
        fixedWidth(field) &&
        bytes
          .subarray(
            reference.metadataBytes + field.fixedOffset!,
            reference.metadataBytes + field.fixedOffset! + fixedWidth(field),
          )
          .some((byte) => byte !== 0)
      )
        throw new Error("Invalid APSE unused fixed bytes");

      if (state === 1)
        Object.defineProperty(document, field.name, {
          value: null,
          enumerable: true,
          writable: true,
          configurable: true,
        });

      continue;
    }

    const data = bytes.subarray(entry.offset, entry.offset + entry.length);

    authenticate(data, entry.digest);
    Object.defineProperty(document, field.name, {
      value: decodeField(field, data, budget),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  const entry = parsed.entries.at(-1)!,
    data = bytes.subarray(entry.offset, entry.offset + entry.length);

  authenticate(data, entry.digest);

  const additional = decodeValue(data, budget);

  if (!additional || typeof additional !== "object" || Array.isArray(additional))
    throw new Error("Invalid APSE additional fields");

  const known = new Set(parsed.layout.fields.map((field) => field.name));

  if (!parsed.layout.allowAdditionalFields && Object.keys(additional).length)
    throw new Error("Invalid APSE additional fields");

  for (const [name, value] of Object.entries(additional)) {
    if (known.has(name)) throw new Error("APSE additional field collides with layout");

    Object.defineProperty(document, name, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  if (logicalValueBytes(document) !== parsed.logicalBytes)
    throw new Error("APSE logical byte size mismatch");

  return document;
}

export function binaryRecordProjection(
  reference: BinaryRecordReference,
  snapshot: LayoutSnapshot,
): RecordProjectionRead {
  reference = Object.freeze({ ...reference });

  bounded(reference.recordBytes);
  bounded(reference.metadataBytes, MAX_METADATA_BYTES);

  fromDigest(reference.recordDigest);
  fromDigest(reference.metadataDigest);

  if (reference.metadataBytes < HEADER_BYTES || reference.metadataBytes > reference.recordBytes)
    throw new Error("Invalid APSE projection reference");

  const layout = snapshot.resolve(reference.layout);

  if (layout.allowAdditionalFields)
    throw new Error("APSE additional-field projection requires complete record decoding");

  return {
    range: { offset: 0, length: reference.metadataBytes },
    expectedDigest: reference.metadataDigest,
    recordBytes: reference.recordBytes,
    workingBytes: () => reference.metadataBytes * 8,
    decodeMetadata(response) {
      if (response.offset !== 0 || response.objectSize !== reference.recordBytes)
        throw new Error("Invalid APSE metadata range response");

      const parsed = directory(response.data, reference, snapshot);

      return {
        logicalBytes: parsed.logicalBytes,
        recordBytes: reference.recordBytes,
        cacheBytes: reference.metadataBytes * 8,
        fields: parsed.layout.fields.flatMap((field, i) => {
          const entry = parsed.entries[i]!;

          return parsed.states[i] === 0
            ? []
            : [
                {
                  field: field.name,
                  offset: entry.offset,
                  length: entry.length,
                  digest: parsed.states[i] === 1 ? "null" : hex(entry.digest),
                },
              ];
        }),
      };
    },
    validateFieldResponse(response, range, version) {
      if (
        !response ||
        response.offset !== range.offset ||
        response.data.length !== range.length ||
        response.objectSize !== reference.recordBytes ||
        response.version !== version
      )
        throw new Error("Invalid APSE field range response");

      return response;
    },
    decodeField(bytes, range) {
      if (range.digest === "null") {
        if (bytes.length) throw new Error("Invalid APSE null range");
        return null;
      }

      const field = layout.fields.find((field) => field.name === range.field);

      if (!field) throw new Error("Unknown APSE projection field");

      authenticate(bytes, fromDigest(range.digest));

      return decodeField(field, bytes);
    },
  };
}
