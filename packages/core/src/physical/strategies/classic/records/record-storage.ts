import { sha256 } from "../../../../integrity/integrity.js";
import type { RecordStorageStrategy } from "../../../contracts/record-storage-strategy.js";
import type { classicReferences } from "../references/reference-storage.js";
import { ResourceExhaustedError } from "../../../../resources/resource-manager.js";
import type { PhysicalCodec, RecordReadRepresentation } from "../../../contracts/physical-codec.js";
import type { PhysicalLayoutStore } from "../../../shared/layouts/layout-store.js";
import { RecordLifecycle } from "../../../shared/records/record-lifecycle.js";

export function createClassicRecords(
  references: ReturnType<typeof classicReferences>,
  codec: PhysicalCodec,
  layouts?: PhysicalLayoutStore,
): RecordStorageStrategy {
  const lifecycle = new RecordLifecycle(codec);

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

      let layout: unknown;
      if (codec.layouts) {
        if (!layouts) throw new Error("Layout-dependent codec requires a storage layout manager");
        layout = (await layouts.prepare(schema, previous, policy ?? "compact", signal, resources))
          .layout;
      }
      return (
        await lifecycle.prepare(document, schema, layout, limits, resources, signal, encoding, 1)
      ).bytes;
    },
    copyBytes(bytes) {
      return lifecycle.copy(bytes);
    },
    logicalBytes(bytes) {
      // Unbound byte writes come from the low-level key/value API, not document encoding.
      return lifecycle.logicalSize(bytes);
    },
    assertConversionSupported() {
      if (codec.records.capabilities().rewrite.kind !== "reencode")
        throw new Error("Record conversion requires the segmented writer encoding");
    },
    decode(bytes, maxBytes = Infinity) {
      const binding = lifecycle.binding(bytes),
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
      const binding = document ? lifecycle.binding(bytes) : undefined;
      return {
        cacheKey: `${codec.formatIdentity}:${sha256(bytes)}`,
        // Metadata and low-level key/value writes are already encoded by their own boundary.
        encode: () => new Uint8Array(lifecycle.persistedBytes(bytes, document)),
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
      if (representation) {
        const descriptor = {
          bytes,
          persistedBytes: bytes,
          preparedSize: bytes.byteLength,
          serializedSize: representation.serializedSize,
          logicalSize: codec.records.logicalSize(document, undefined, layout),
          integrity: representation.integrity,
          representation: representation.representation,
        };
        lifecycle.bind(bytes, descriptor, layout);
      }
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
