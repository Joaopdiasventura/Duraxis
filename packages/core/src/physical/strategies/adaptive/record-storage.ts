import type {
  RecordStorageStrategy,
  RecordReadContext,
} from "../../contracts/record-storage-strategy.js";
import type { createAdaptiveReferences } from "./references.js";
import { AdaptiveLayoutStore } from "./layout-store.js";
import { ResourceExhaustedError } from "../../../resources/resource-manager.js";
import type { PhysicalCodec, RecordReadRepresentation } from "../../contracts/physical-codec.js";
import type {
  CollectionDefinition,
  DocumentRecord,
} from "../../../catalog/collection-schema-model.js";
import type { ResourceLimits } from "../../../resources/resource-manager.js";
import { sha256 } from "../../../integrity/integrity.js";
import { RecordLifecycle } from "../../shared/records/record-lifecycle.js";
type LayoutRecordReference = RecordReadRepresentation & {
  readonly representation: Extract<
    RecordReadRepresentation["representation"],
    { kind: "layout-bound" }
  >;
};

export function createAdaptiveRecords(
  references: ReturnType<typeof createAdaptiveReferences>,
  layouts: AdaptiveLayoutStore,
  policy: "compact" | "grouped" | "selective",
  codec: PhysicalCodec,
  observeRead?: RecordStorageStrategy["observeRead"],
  workload?: RecordStorageStrategy["workload"],
): RecordStorageStrategy {
  const lifecycle = new RecordLifecycle(codec);

  const required = (bytes: Uint8Array) => {
    const value = lifecycle.binding(bytes);

    if (!value || value.descriptor.representation.kind !== "layout-bound")
      throw new Error("APSE document has no authenticated layout binding");

    return {
      reference: {
        serializedSize: value.descriptor.serializedSize,
        integrity: value.descriptor.integrity,
        representation: value.descriptor.representation,
      },
      layout: value.layout,
      logical: value.descriptor.logicalSize,
    };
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
      return lifecycle.copy(bytes);
    },
    logicalBytes(bytes) {
      return lifecycle.logicalSize(bytes);
    },
    async prepareDocument(document, schema, previous, limits, resources, signal, requestedPolicy) {
      const prepared = await layouts.prepare(
        schema,
        previous,
        requestedPolicy ?? (previous ? undefined : policy),
        signal,
        resources,
      );

      const encoded = await lifecycle.prepare(
        document,
        schema,
        prepared.layout,
        limits,
        resources,
        signal,
        undefined,
        8,
      );
      if (encoded.representation.kind !== "layout-bound")
        throw new Error("Layout-backed physical engine requires a layout-bound record descriptor");
      return encoded.bytes;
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
        encode: () => new Uint8Array(lifecycle.persistedBytes(bytes, document)),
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
      const existing = lifecycle.binding(bytes)?.descriptor;
      lifecycle.bind(
        bytes,
        {
          bytes: existing?.bytes ?? bytes,
          persistedBytes: existing?.persistedBytes ?? bytes,
          preparedSize: existing?.preparedSize ?? bytes.byteLength,
          serializedSize: bound.reference.serializedSize,
          logicalSize: codec.records.logicalSize(document, undefined, bound.layout),
          integrity: bound.reference.integrity,
          representation: bound.reference.representation,
        },
        bound.layout,
      );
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
    lifecycle = new RecordLifecycle(codec);
  return Object.freeze<RecordStorageStrategy>({
    workload,
    observeRead,
    copyBytes(bytes) {
      return lifecycle.copy(bytes);
    },
    logicalBytes(bytes) {
      // Unbound byte writes are opaque key/value payloads, not codec records.
      return lifecycle.logicalSize(bytes);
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
      return (
        await lifecycle.prepare(document, schema, undefined, limits, resources, signal, encoding)
      ).bytes;
    },
    assertConversionSupported() {
      throw new Error("This record codec does not support physical layout conversion");
    },
    decode(bytes, maxBytes = Infinity) {
      const binding = lifecycle.binding(bytes);
      if (binding && binding.descriptor.logicalSize > maxBytes)
        throw new ResourceExhaustedError("documentBytes", maxBytes);
      const document = codec.records.decode(
        bytes,
        undefined,
        binding?.layout,
        maxBytes,
        binding && {
          serializedSize: binding.descriptor.serializedSize,
          integrity: binding.descriptor.integrity,
          representation: binding.descriptor.representation,
        },
      );
      if (codec.records.logicalSize(document, undefined, binding?.layout) > maxBytes)
        throw new ResourceExhaustedError("documentBytes", maxBytes);
      return document;
    },
    planWrite(bytes, document) {
      const owned = lifecycle.copy(bytes),
        binding = document ? lifecycle.binding(bytes) : undefined;
      return {
        cacheKey: `${codec.id}:${hash(owned)}`,
        encode: () => new Uint8Array(lifecycle.persistedBytes(bytes, document)),
        reference: (data) => references.objectKey(data, binding?.descriptor),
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
