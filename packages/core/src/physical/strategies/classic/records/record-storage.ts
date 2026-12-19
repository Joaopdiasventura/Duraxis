import { sha256 } from "../../../../integrity/integrity.js";
import type { RecordStorageStrategy } from "../../../contracts/record-storage-strategy.js";
import type { classicReferences } from "../references/reference-storage.js";
import { ResourceExhaustedError } from "../../../../resources/resource-manager.js";
import type { PhysicalCodec } from "../../../contracts/physical-codec.js";

export function createClassicRecords(
  references: ReturnType<typeof classicReferences>,
  codec: PhysicalCodec,
): RecordStorageStrategy {
  const capability = codec.records.capabilities(),
    selective = capability.fieldRead.kind === "storage-ranges" && !codec.layouts;

  return Object.freeze<RecordStorageStrategy>({
    async prepareDocument(
      document,
      schema,
      _previous,
      limits,
      _resources,
      signal,
      policy,
      encoding,
    ) {
      signal?.throwIfAborted();

      if (policy !== undefined) throw new Error("CPSE does not admit binary record layouts");

      return codec.records.encode(document, schema, undefined, limits, encoding);
    },
    copyBytes: (bytes) => new Uint8Array(bytes),
    logicalBytes: (bytes) => bytes.byteLength,
    assertConversionSupported() {
      if (!selective) throw new Error("Record conversion requires the segmented writer encoding");
    },
    decode(bytes, maxBytes = Infinity) {
      const document = codec.records.decode(bytes, undefined, undefined, maxBytes);
      if (codec.records.logicalSize(document) > maxBytes)
        throw new ResourceExhaustedError("documentBytes", maxBytes);
      return document;
    },
    planWrite(bytes, document) {
      const extended = selective && document;

      return {
        cacheKey: `${codec.id}:${sha256(bytes)}`,
        ...(extended
          ? {
              workingBytes: codec.records.finalizationWorkingBytes?.(bytes) ?? bytes.byteLength * 2,
            }
          : {}),
        encode: () => (extended ? codec.records.finalize(bytes) : bytes),
        reference: (data) => references.objectKey(data, extended),
      };
    },
    planRead(reference, documentLimit, storageLimit) {
      references.validateObjectKey(reference);
      const projection = codec.records.planStorageRead?.(reference);
      const capabilities = codec.records.capabilities();

      return {
        maxBytes: projection ? Math.min(projection.recordBytes, storageLimit) : documentLimit,
        capabilities: projection
          ? { ...capabilities, fieldRead: { kind: "storage-ranges", authentication: "per-field" } }
          : capabilities,
        ...(projection ? { projection } : {}),
      };
    },
    verifyReference(reference, data) {
      codec.records.verifyReference?.(reference, data);
    },
  });
}
