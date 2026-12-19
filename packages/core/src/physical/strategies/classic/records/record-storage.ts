import { sha256 } from "../../../../integrity/integrity.js";
import type { RecordStorageStrategy } from "../../../contracts/record-storage-strategy.js";
import type { classicReferences } from "../references/reference-storage.js";
import { estimateBytes, ResourceExhaustedError } from "../../../../resources/resource-manager.js";
import type {
  PhysicalCodec,
  RecordEncodingDescriptor,
  RecordReadRepresentation,
} from "../../../contracts/physical-codec.js";
import type { PhysicalLayoutStore } from "../../../shared/layouts/layout-store.js";

type PreparedBinding = { readonly descriptor: RecordEncodingDescriptor; readonly layout?: unknown };

export function createClassicRecords(
  references: ReturnType<typeof classicReferences>,
  codec: PhysicalCodec,
  layouts?: PhysicalLayoutStore,
): RecordStorageStrategy {
  const bindings = new WeakMap<Uint8Array, PreparedBinding>();

  async function resolveLayout(
    reference: RecordReadRepresentation | undefined,
    context?: Parameters<RecordStorageStrategy["planRead"]>[3],
  ): Promise<unknown> {
    if (reference?.representation.kind !== "layout-bound") return undefined;
    if (!codec.layouts || !layouts || !references.layoutKey)
      throw new Error("Persisted record requires an unavailable layout codec");
    return layouts.load(
      references.layoutKey(reference.representation.layoutIdentity),
      context?.signal,
      context?.storage,
      context?.resources,
    );
  }

  return Object.freeze<RecordStorageStrategy>({
    async prepareDocument(document, schema, previous, limits, resources, signal, policy, encoding) {
      signal?.throwIfAborted();
      if (policy !== undefined && !codec.layouts)
        throw new Error("Selected codec does not support schema layouts");

      const working = estimateBytes(
        document,
        limits.maxTransactionWorkingBytes,
        limits.maxDocumentDepth,
      );
      const reservation = resources?.reserve({ workingBytes: encoding?.bytes ?? working });
      try {
        let layout: unknown;
        if (codec.layouts) {
          if (!layouts) throw new Error("Layout-dependent codec requires a storage layout manager");
          layout = (await layouts.prepare(schema, previous, policy ?? "compact", signal, resources))
            .layout;
        }

        const descriptor = codec.records.encodeDetailed(document, schema, layout, limits, encoding);
        if (descriptor.logicalSize > limits.maxDocumentBytes)
          throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
        if (descriptor.serializedSize > limits.maxStorageReadBytes)
          throw new ResourceExhaustedError("storageReadBytes", limits.maxStorageReadBytes);
        if (
          descriptor.preparedSize !== descriptor.bytes.byteLength ||
          descriptor.serializedSize !== descriptor.persistedBytes.byteLength
        )
          throw new Error("Codec returned inconsistent record size metadata");
        reservation?.resize({
          workingBytes:
            descriptor.preparedSize +
            descriptor.serializedSize +
            codec.records.finalizationWorkingBytes(descriptor.bytes),
        });
        bindings.set(descriptor.bytes, { descriptor, ...(layout === undefined ? {} : { layout }) });
        return descriptor.bytes;
      } finally {
        reservation?.release();
      }
    },
    copyBytes(bytes) {
      const copy = new Uint8Array(bytes),
        binding = bindings.get(bytes);
      if (binding) bindings.set(copy, binding);
      return copy;
    },
    logicalBytes(bytes) {
      const binding = bindings.get(bytes);
      // Unbound byte writes come from the low-level key/value API, not document encoding.
      return binding?.descriptor.logicalSize ?? bytes.byteLength;
    },
    assertConversionSupported() {
      if (codec.records.capabilities().rewrite.kind !== "reencode")
        throw new Error("Record conversion requires the segmented writer encoding");
    },
    decode(bytes, maxBytes = Infinity) {
      const binding = bindings.get(bytes),
        reference: RecordReadRepresentation | undefined = binding
          ? {
              serializedSize: binding.descriptor.serializedSize,
              integrity: binding.descriptor.integrity,
              representation: binding.descriptor.representation,
            }
          : undefined,
        document = codec.records.decode(bytes, undefined, binding?.layout, maxBytes, reference);
      if (codec.records.logicalSize(document, undefined, binding?.layout) > maxBytes)
        throw new ResourceExhaustedError("documentBytes", maxBytes);
      return document;
    },
    planWrite(bytes, document) {
      const binding = document ? bindings.get(bytes) : undefined;
      return {
        cacheKey: `${codec.formatIdentity}:${sha256(bytes)}`,
        // Metadata and low-level key/value writes are already encoded by their own boundary.
        encode: () =>
          new Uint8Array(
            binding?.descriptor.persistedBytes ??
              (document ? codec.records.finalize(bytes) : bytes),
          ),
        reference: (data) =>
          binding
            ? references.objectKey(data, {
                serializedSize: binding.descriptor.serializedSize,
                integrity: binding.descriptor.integrity,
                representation: binding.descriptor.representation,
              })
            : references.objectKey(
                data,
                document && codec.references.objectSuffix.kind === "supported" ? true : undefined,
              ),
      };
    },
    planRead(reference, documentLimit, storageLimit, context) {
      references.validateObjectKey(reference);
      const representation = references.recordRepresentation?.(reference);
      const makePlan = (layout?: unknown) => {
        const operation = codec.records.planStorageRead(representation ?? reference, layout),
          projection = operation.kind === "authenticated-ranges" ? operation.plan : undefined,
          recordBytes = representation?.serializedSize;
        return {
          maxBytes: projection
            ? Math.min(projection.recordBytes, storageLimit)
            : Math.min(recordBytes ?? documentLimit, documentLimit, storageLimit),
          capabilities: codec.records.capabilities(representation?.representation, layout),
          ...(projection ? { projection } : {}),
        };
      };
      return representation?.representation.kind === "layout-bound"
        ? resolveLayout(representation, context).then(makePlan)
        : makePlan();
    },
    async verifyReference(reference, bytes, context) {
      const representation = references.recordRepresentation?.(reference),
        layout = await resolveLayout(representation, context);
      codec.records.verifyReference(representation ?? reference, bytes);
      const document = codec.records.decode(bytes, undefined, layout, undefined, representation);
      if (representation)
        bindings.set(bytes, {
          descriptor: {
            bytes,
            persistedBytes: bytes,
            preparedSize: bytes.byteLength,
            serializedSize: representation.serializedSize,
            logicalSize: codec.records.logicalSize(document, undefined, layout),
            integrity: representation.integrity,
            representation: representation.representation,
          },
          ...(layout === undefined ? {} : { layout }),
        });
    },
    referencedLayouts(reference) {
      const representation = references.recordRepresentation?.(reference);
      return representation?.representation.kind === "layout-bound" && references.layoutKey
        ? [references.layoutKey(representation.representation.layoutIdentity)]
        : [];
    },
    async verifyStored(reference, bytes, context) {
      references.verifyObject(reference, bytes);
      if (references.recordRepresentation?.(reference))
        await this.verifyReference(reference, bytes, context);
    },
  });
}
