import type {
  CollectionDefinition,
  DocumentRecord,
} from "../../../catalog/collection-schema-model.js";
import type { PhysicalCodec, RecordEncodingDescriptor } from "../../contracts/physical-codec.js";
import type { ResourceLimits, ResourceScope } from "../../../resources/resource-manager.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";

export interface PreparedRecordBinding {
  readonly descriptor: RecordEncodingDescriptor;
  readonly layout?: unknown;
}

/** Shared codec-owned record lifecycle used by physical strategies. */
export class RecordLifecycle {
  readonly #codec: PhysicalCodec;
  readonly #bindings = new WeakMap<Uint8Array, PreparedRecordBinding>();

  constructor(codec: PhysicalCodec) {
    this.#codec = codec;
  }

  async prepare(
    document: DocumentRecord,
    schema: CollectionDefinition,
    layout: unknown,
    limits: Readonly<ResourceLimits>,
    resources?: ResourceScope,
    signal?: AbortSignal,
    encoding?: { readonly bytes: number; readonly depth: number },
    workingMultiplier = 2,
  ): Promise<RecordEncodingDescriptor> {
    signal?.throwIfAborted();
    const estimated = estimateBytes(
      document,
      limits.maxTransactionWorkingBytes,
      limits.maxDocumentDepth,
    );
    const reservation = resources?.reserve({ workingBytes: estimated * workingMultiplier });
    try {
      const descriptor = this.#codec.records.encodeDetailed(
        document,
        schema,
        layout,
        limits,
        encoding,
      );
      if (descriptor.logicalSize > limits.maxDocumentBytes)
        throw new ResourceExhaustedError("documentBytes", limits.maxDocumentBytes);
      if (descriptor.preparedSize !== descriptor.bytes.byteLength)
        throw new Error("Codec returned inconsistent prepared record size");
      if (descriptor.serializedSize !== descriptor.persistedBytes.byteLength)
        throw new Error("Codec returned inconsistent persisted record size");
      if (descriptor.serializedSize > limits.maxStorageReadBytes)
        throw new ResourceExhaustedError("storageReadBytes", limits.maxStorageReadBytes);
      reservation?.resize({
        workingBytes: Math.max(
          estimated * workingMultiplier,
          estimated +
            descriptor.preparedSize +
            descriptor.serializedSize +
            this.#codec.records.finalizationWorkingBytes(descriptor.bytes),
        ),
      });
      this.bind(descriptor.bytes, descriptor, layout);
      return descriptor;
    } finally {
      reservation?.release();
    }
  }

  bind(bytes: Uint8Array, descriptor: RecordEncodingDescriptor, layout?: unknown): void {
    this.#bindings.set(bytes, { descriptor, ...(layout === undefined ? {} : { layout }) });
  }

  binding(bytes: Uint8Array): PreparedRecordBinding | undefined {
    return this.#bindings.get(bytes);
  }

  copy(bytes: Uint8Array): Uint8Array {
    const copy = new Uint8Array(bytes);
    const binding = this.#bindings.get(bytes);
    if (binding) this.#bindings.set(copy, binding);
    return copy;
  }

  logicalSize(bytes: Uint8Array): number {
    return this.#bindings.get(bytes)?.descriptor.logicalSize ?? bytes.byteLength;
  }

  /** Returns the finalized representation only for document writes. */
  persistedBytes(bytes: Uint8Array, document: boolean): Uint8Array {
    const binding = document ? this.#bindings.get(bytes) : undefined;
    if (binding) return binding.descriptor.persistedBytes;
    return document ? this.#codec.records.finalize(bytes) : bytes;
  }
}
