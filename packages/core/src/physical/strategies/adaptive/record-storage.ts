import type {
  RecordStorageStrategy,
  RecordReadContext,
} from "../../contracts/record-storage-strategy.js";
import type { createAdaptiveReferences } from "./references.js";
import { AdaptiveLayoutStore } from "./layout-store.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";
import type {
  PhysicalCodec,
  RecordEncodingDescriptor,
  RecordReadRepresentation,
} from "../../contracts/physical-codec.js";
import type {
  CollectionDefinition,
  DocumentRecord,
} from "../../../catalog/collection-schema-model.js";
import type { ResourceLimits } from "../../../resources/resource-manager.js";
import { sha256 } from "../../../integrity/integrity.js";
type LayoutRecordReference = RecordReadRepresentation & {
  readonly representation: Extract<
    RecordReadRepresentation["representation"],
    { kind: "layout-bound" }
  >;
};
type Binding = { reference: LayoutRecordReference; layout: unknown; logical: number };

export function createAdaptiveRecords(
  references: ReturnType<typeof createAdaptiveReferences>,
  layouts: AdaptiveLayoutStore,
  policy: "compact" | "grouped" | "selective",
  codec: PhysicalCodec,
  observeRead?: RecordStorageStrategy["observeRead"],
  workload?: RecordStorageStrategy["workload"],
): RecordStorageStrategy {
  const bindings = new WeakMap<Uint8Array, Binding>();

  const required = (bytes: Uint8Array) => {
    const value = bindings.get(bytes);

    if (!value) throw new Error("APSE document has no authenticated layout binding");

    return value;
  };

  async function resolve(
    key: string,
    context?: RecordReadContext,
  ): Promise<{ reference: LayoutRecordReference; layout: unknown }> {
    const descriptor = references.recordRepresentation(key);

    if (!descriptor || descriptor.representation.kind !== "layout-bound")
      throw new Error("APSE layout-bound document reference required");
    const reference: LayoutRecordReference = {
      ...descriptor,
      representation: descriptor.representation,
    };

    const layout = await layouts.load(
      references.layoutKey(reference.representation.layoutIdentity),
      context?.signal,
      context?.storage,
      context?.resources,
    );

    if (context?.entity && codec.layouts?.describe(layout).entity !== context.entity)
      throw new Error("APSE record belongs to a different entity");

    return { reference, layout };
  }

  function projectionFor(reference: LayoutRecordReference, layout: unknown) {
    const operation = codec.records.planStorageRead(reference, layout);
    return {
      layout,
      operation,
      projection: operation.kind === "authenticated-ranges" ? operation.plan : undefined,
    };
  }

  return {
    workload,
    async policyForLayout(reference, context) {
      const layout = await layouts.load(
        reference,
        context?.signal,
        context?.storage,
        context?.resources,
      );
      return codec.layouts!.describe(layout).recordPolicy;
    },
    observeRead,
    estimateRead(bytes, fields) {
      const binding = required(bytes),
        { projection } = projectionFor(binding.reference, binding.layout);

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
      const estimatedWorking = estimateBytes(
        document,
        limits.maxTransactionWorkingBytes,
        limits.maxDocumentDepth,
      );
      const held = resources?.reserve({
        workingBytes: estimatedWorking * 8,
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

        const encoded = codec.records.encodeDetailed(document, schema, prepared.layout);
        if (encoded.preparedSize !== encoded.bytes.byteLength)
          throw new Error("Codec returned inconsistent prepared record size");
        if (encoded.serializedSize > limits.maxStorageReadBytes)
          throw new ResourceExhaustedError("storageReadBytes", limits.maxStorageReadBytes);
        if (encoded.representation.kind !== "layout-bound")
          throw new Error(
            "Layout-backed physical engine requires a layout-bound record descriptor",
          );
        const reference: LayoutRecordReference = {
          serializedSize: encoded.serializedSize,
          integrity: encoded.integrity,
          representation: encoded.representation,
        };
        const size = encoded.logicalSize;

        if (size > limits.maxDocumentBytes)
          throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
        held?.resize({
          workingBytes: Math.max(
            estimatedWorking * 8,
            estimatedWorking * 2 +
              encoded.preparedSize +
              encoded.serializedSize +
              codec.records.finalizationWorkingBytes(encoded.bytes),
          ),
        });

        bindings.set(encoded.bytes, {
          reference,
          layout: prepared.layout,
          logical: size,
        });

        return encoded.bytes;
      } finally {
        held?.release();
      }
    },
    decode(bytes, maximum = Infinity) {
      const binding = required(bytes);

      if (binding.logical > maximum) throw new ResourceExhaustedError("documentBytes", maximum);

      return codec.records.decode(bytes, undefined, binding.layout, undefined, binding.reference);
    },
    planWrite(bytes, document) {
      const bound = document ? required(bytes) : undefined;

      return {
        cacheKey: sha256(bytes),
        workingBytes: bytes.length * 2,
        encode: () => bytes,
        reference: (data) =>
          bound ? references.recordKey(data, bound.reference) : references.objectKey(data),
      };
    },
    async planRead(key, documentLimit, storageLimit, context) {
      const bound = await resolve(key, context);
      const { layout, projection } = projectionFor(bound.reference, bound.layout);

      return {
        maxBytes: Math.min(bound.reference.serializedSize, storageLimit),
        capabilities: codec.records.capabilities(bound.reference.representation, layout),
        ...(projection ? { projection } : {}),
      };
    },
    async verifyReference(key, bytes, context) {
      // PrimaryIndex verifies the complete object reference immediately before this binding step.
      const bound = await resolve(key, context);

      codec.records.verifyReference(bound.reference, bytes);
      const document = codec.records.decode(
        bytes,
        undefined,
        bound.layout,
        undefined,
        bound.reference,
      );
      bindings.set(bytes, { ...bound, logical: codec.records.logicalSize(document) });
    },
    referencedLayouts(key) {
      const ref = references.recordRepresentation(key);
      return ref?.representation.kind === "layout-bound"
        ? [references.layoutKey(ref.representation.layoutIdentity)]
        : [];
    },
    async verifyStored(key, bytes, context) {
      const reference = references.recordRepresentation(key);
      if (reference?.representation.kind === "layout-bound") {
        const binding = await resolve(key, context);

        codec.records.verifyReference(binding.reference, bytes);
        codec.records.decode(bytes, undefined, binding.layout, undefined, binding.reference);
      } else references.verifyObject(key, bytes);
    },
    assertConversionSupported() {
      throw new Error("APSE reorganization requires an explicit physical operation");
    },
  };
}

/** Record adapter for codecs whose representation does not depend on persisted layouts. */
export function createAdaptivePlainRecords(
  references: ReturnType<typeof createAdaptiveReferences>,
  codec: PhysicalCodec,
  observeRead?: RecordStorageStrategy["observeRead"],
  workload?: RecordStorageStrategy["workload"],
): RecordStorageStrategy {
  if (codec.layouts) throw new TypeError("Layout codec requires the layout-backed record adapter");
  const hash = sha256,
    descriptors = new WeakMap<Uint8Array, RecordEncodingDescriptor>();
  return Object.freeze<RecordStorageStrategy>({
    workload,
    observeRead,
    copyBytes(bytes) {
      const copy = new Uint8Array(bytes),
        descriptor = descriptors.get(bytes);
      if (descriptor) descriptors.set(copy, descriptor);
      return copy;
    },
    logicalBytes(bytes) {
      const descriptor = descriptors.get(bytes);
      // Unbound byte writes are opaque key/value payloads, not codec records.
      return descriptor?.logicalSize ?? bytes.byteLength;
    },
    async prepareDocument(
      document: DocumentRecord,
      schema: CollectionDefinition,
      _previous,
      limits: Readonly<ResourceLimits>,
      resources,
      signal,
      _policy,
      encoding,
    ) {
      signal?.throwIfAborted();
      const estimatedWorking = estimateBytes(
          document,
          limits.maxTransactionWorkingBytes,
          limits.maxDocumentDepth,
        ),
        held = resources?.reserve({ workingBytes: estimatedWorking * 2 });
      try {
        const encoded = codec.records.encodeDetailed(document, schema, undefined, limits, encoding);
        if (encoded.logicalSize > limits.maxDocumentBytes)
          throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
        if (encoded.preparedSize !== encoded.bytes.byteLength)
          throw new Error("Codec returned inconsistent prepared record size");
        if (encoded.serializedSize > limits.maxStorageReadBytes)
          throw new ResourceExhaustedError("storageReadBytes", limits.maxStorageReadBytes);
        if (encoded.serializedSize !== encoded.persistedBytes.byteLength)
          throw new Error("Codec returned an inconsistent persisted record size");
        held?.resize({
          workingBytes: Math.max(
            estimatedWorking * 2,
            estimatedWorking +
              encoded.preparedSize +
              encoded.serializedSize +
              codec.records.finalizationWorkingBytes(encoded.bytes),
          ),
        });
        descriptors.set(encoded.bytes, encoded);
        return encoded.bytes;
      } finally {
        held?.release();
      }
    },
    assertConversionSupported() {
      throw new Error("This record codec does not support physical layout conversion");
    },
    decode(bytes, maxBytes = Infinity) {
      const document = codec.records.decode(bytes);
      if (codec.records.logicalSize(document) > maxBytes)
        throw new ResourceExhaustedError("documentBytes", maxBytes);
      return document;
    },
    planWrite(bytes, document) {
      const owned = new Uint8Array(bytes),
        descriptor = document ? descriptors.get(bytes) : undefined;
      if (descriptor) descriptors.set(owned, descriptor);
      return {
        cacheKey: `${codec.id}:${hash(owned)}`,
        encode: () => new Uint8Array(descriptor?.persistedBytes ?? owned),
        reference: (data) => references.objectKey(data, descriptor),
      };
    },
    planRead(reference, documentLimit, storageLimit) {
      references.validateObjectKey(reference);
      const representation = references.recordRepresentation(reference),
        operation = codec.records.planStorageRead(representation ?? reference),
        projection = operation.kind === "authenticated-ranges" ? operation.plan : undefined;
      return {
        maxBytes: projection
          ? Math.min(projection.recordBytes, storageLimit)
          : Math.min(representation?.serializedSize ?? documentLimit, documentLimit, storageLimit),
        capabilities: codec.records.capabilities(representation?.representation),
        ...(projection ? { projection } : {}),
      };
    },
    verifyReference(reference, bytes) {
      references.verifyObject(reference, bytes);
      const representation = references.recordRepresentation(reference);
      if (representation) codec.records.verifyReference(representation, bytes);
    },
    async verifyStored(reference, bytes) {
      references.verifyObject(reference, bytes);
      const representation = references.recordRepresentation(reference);
      if (representation) {
        codec.records.verifyReference(representation, bytes);
        codec.records.decode(bytes);
      }
    },
  });
}
