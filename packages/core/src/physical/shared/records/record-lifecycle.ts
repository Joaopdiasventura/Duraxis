import type {
  CollectionDefinition,
  DocumentRecord,
} from "../../../catalog/collection-schema-model.js";
import type { PhysicalCodec, RecordEncodingDescriptor } from "../../contracts/physical-codec.js";
import type {
  RecordReadRepresentation,
  RecordValidationResult,
} from "../../contracts/physical-codec.js";
import type { ResourceLimits, ResourceScope } from "../../../resources/resource-manager.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";
import { sha256 } from "../../../integrity/integrity.js";

export interface PreparedRecordBinding {
  readonly descriptor?: RecordEncodingDescriptor;
  readonly reference?: RecordReadRepresentation;
  readonly layout?: unknown;
  readonly verifiedBytesDigest?: string;
  readonly validatedDocument?: DocumentRecord;
}

export interface PersistedRecordWrite {
  readonly bytes: Uint8Array;
  readonly descriptor?: RecordEncodingDescriptor;
  readonly reference?: RecordReadRepresentation;
  readonly cacheKey: string;
}

export function recordEncodingRequiresLayout(codec: PhysicalCodec): boolean {
  const operation = codec.records.capabilities().encode;
  return operation.kind === "schema-dependent" && operation.layoutRequired;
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
    this.#bindings.set(bytes, {
      descriptor,
      reference: {
        serializedSize: descriptor.serializedSize,
        integrity: descriptor.integrity,
        representation: descriptor.representation,
      },
      ...(layout === undefined ? {} : { layout }),
    });
  }

  bindReference(bytes: Uint8Array, reference: RecordReadRepresentation, layout?: unknown): void {
    const current = this.#bindings.get(bytes);
    this.#bindings.set(bytes, {
      ...(current?.descriptor ? { descriptor: current.descriptor } : {}),
      reference,
      ...(layout === undefined ? {} : { layout }),
      verifiedBytesDigest: sha256(bytes),
    });
  }

  bindVerifiedBytes(bytes: Uint8Array): void {
    this.#bindings.set(bytes, {
      ...this.#bindings.get(bytes),
      verifiedBytesDigest: sha256(bytes),
    });
  }

  bindValidation(bytes: Uint8Array, validation: RecordValidationResult): void {
    if (validation.kind !== "decoded-document") return;
    const current = this.#bindings.get(bytes);
    if (!current || current.verifiedBytesDigest !== sha256(bytes))
      throw new Error("Record validation evidence is not bound to the verified bytes");
    this.#bindings.set(bytes, { ...current, validatedDocument: validation.document });
  }

  takeValidatedDocument(bytes: Uint8Array): DocumentRecord | undefined {
    const current = this.#bindings.get(bytes);
    if (!current?.validatedDocument) return undefined;
    if (current.verifiedBytesDigest !== sha256(bytes))
      throw new Error("Verified record bytes changed after validation");
    this.#bindings.set(bytes, { ...current, validatedDocument: undefined });
    return current.validatedDocument;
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
    return this.#bindings.get(bytes)?.descriptor?.logicalSize ?? bytes.byteLength;
  }

  write(bytes: Uint8Array, document: boolean, identity: string): PersistedRecordWrite {
    const owned = this.copy(bytes),
      binding = document ? this.#bindings.get(owned) : undefined,
      descriptor = binding?.descriptor,
      reference = binding?.reference,
      persisted = new Uint8Array(
        descriptor
          ? descriptor.persistedBytes
          : reference || !document
            ? owned
            : this.#codec.records.finalize(owned),
      );
    const descriptorIdentity = reference
      ? JSON.stringify([reference.serializedSize, reference.integrity, reference.representation])
      : "opaque";

    return {
      bytes: persisted,
      ...(descriptor ? { descriptor } : {}),
      ...(reference ? { reference } : {}),
      cacheKey: `${identity}:${sha256(persisted)}:${sha256(new TextEncoder().encode(descriptorIdentity))}`,
    };
  }
}
