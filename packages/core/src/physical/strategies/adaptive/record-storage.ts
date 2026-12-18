import type {
  RecordStorageStrategy,
  RecordReadContext,
} from "../../contracts/record-storage-strategy.js";
import type { createAdaptiveReferences } from "./references.js";
import { AdaptiveLayoutStore } from "./layout-store.js";
import { LayoutSnapshot, type EntityLayout } from "./layout.js";
import {
  encodeBinaryRecord,
  decodeBinaryRecord,
  binaryRecordProjection,
  type BinaryRecordReference,
} from "./records.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";
import { digest } from "./binary.js";

type Binding = { reference: BinaryRecordReference; snapshot: LayoutSnapshot; logical: number };

export function createAdaptiveRecords(
  references: ReturnType<typeof createAdaptiveReferences>,
  layouts: AdaptiveLayoutStore,
  policy: EntityLayout["recordPolicy"],
  observeRead?: RecordStorageStrategy["observeRead"],
  workload?: RecordStorageStrategy["workload"],
): RecordStorageStrategy {
  const bindings = new WeakMap<Uint8Array, Binding>();

  const logical = (data: Uint8Array) =>
    new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(48, true);

  const required = (bytes: Uint8Array) => {
    const value = bindings.get(bytes);

    if (!value) throw new Error("APSE document has no authenticated layout binding");

    return value;
  };

  async function resolve(key: string, context?: RecordReadContext) {
    const reference = references.recordReference(key);

    if (!reference) throw new Error("APSE document reference required");

    const layout = await layouts.load(
      references.layoutKey(reference.layout),
      context?.signal,
      context?.storage,
      context?.resources,
    );

    if (context?.entity && layout.entity !== context.entity)
      throw new Error("APSE record belongs to a different entity");

    return { reference, snapshot: new LayoutSnapshot([layout]) };
  }

  return {
    workload,
    async policyForLayout(reference, context) {
      return (await layouts.load(reference, context?.signal, context?.storage, context?.resources))
        .recordPolicy;
    },
    observeRead,
    estimateRead(bytes, fields) {
      const binding = required(bytes),
        projection = binaryRecordProjection(binding.reference, binding.snapshot);

      if (!fields || !projection)
        return { requests: 1, bytes: bytes.length, decodedBytes: binding.logical };

      const metadata = projection.decodeMetadata({
        data: bytes.subarray(0, projection.range.length),
        offset: 0,
        objectSize: bytes.length,
        version: "prepared",
        physicalBytesRead: projection.range.length,
      });

      const wanted = new Set(fields),
        ranges = new Map<string, number>();

      let decodedBytes = 0;

      for (const field of metadata.fields)
        if (wanted.has(field.field)) {
          ranges.set(`${field.offset}:${field.length}`, field.length);
          decodedBytes += field.valueLength ?? field.length;
        }

      return {
        requests: 1 + ranges.size,
        bytes: projection.range.length + [...ranges.values()].reduce((sum, size) => sum + size, 0),
        decodedBytes,
      };
    },
    copyBytes(bytes) {
      const data = new Uint8Array(bytes),
        binding = bindings.get(bytes);

      if (binding) bindings.set(data, binding);

      return data;
    },
    logicalBytes(bytes) {
      return bindings.get(bytes)?.logical ?? bytes.length;
    },
    async prepareDocument(document, schema, previous, limits, resources, signal, requestedPolicy) {
      const held = resources?.reserve({
        workingBytes:
          estimateBytes(document, limits.maxTransactionWorkingBytes, limits.maxDocumentDepth) * 8,
      });

      try {
        const prepared = await layouts.prepare(
          schema,
          previous,
          requestedPolicy ?? (previous ? undefined : policy),
          signal,
          resources,
        );

        signal?.throwIfAborted();

        const record = encodeBinaryRecord(prepared.layout, document),
          size = logical(record.bytes);

        if (size > limits.maxDocumentBytes)
          throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);

        bindings.set(record.bytes, {
          reference: record.reference,
          snapshot: new LayoutSnapshot([prepared.layout]),
          logical: size,
        });

        return record.bytes;
      } finally {
        held?.release();
      }
    },
    decode(bytes, maximum = Infinity) {
      const binding = required(bytes);

      if (binding.logical > maximum) throw new ResourceExhaustedError("documentBytes", maximum);

      return decodeBinaryRecord(bytes, binding.reference, binding.snapshot);
    },
    planWrite(bytes, document) {
      const bound = document ? required(bytes) : undefined;

      return {
        cacheKey: Buffer.from(digest(bytes)).toString("hex"),
        workingBytes: bytes.length * 2,
        encode: () => bytes,
        reference: (data) =>
          bound ? references.recordKey(data, bound.reference) : references.objectKey(data),
      };
    },
    async planRead(key, documentLimit, storageLimit, context) {
      const bound = await resolve(key, context);
      const projection = binaryRecordProjection(bound.reference, bound.snapshot);

      return {
        maxBytes: Math.min(bound.reference.recordBytes, storageLimit),
        ...(projection ? { projection } : {}),
      };
    },
    async verifyReference(key, bytes, context) {
      // PrimaryIndex verifies the complete object reference immediately before this binding step.
      const bound = await resolve(key, context);

      if (
        bytes.length < 52 ||
        !Buffer.from(bytes.subarray(16, 48)).equals(Buffer.from(bound.reference.layout, "hex"))
      )
        throw new Error("APSE record/layout reference mismatch");

      bindings.set(bytes, { ...bound, logical: logical(bytes) });
    },
    referencedLayouts(key) {
      const ref = references.recordReference(key);
      return ref ? [references.layoutKey(ref.layout)] : [];
    },
    async verifyStored(key, bytes, context) {
      if (references.recordReference(key)) {
        const binding = await resolve(key, context);

        decodeBinaryRecord(bytes, binding.reference, binding.snapshot);
      } else references.verifyObject(key, bytes);
    },
    assertConversionSupported() {
      throw new Error("APSE reorganization requires an explicit physical operation");
    },
  };
}
