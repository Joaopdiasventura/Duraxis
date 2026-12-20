import type {
  CollectionDefinition,
  DocumentRecord,
} from "../../../catalog/collection-schema-model.js";
import type {
  PhysicalCodec,
  RecordDecodingContext,
  RecordEncodingDescriptor,
} from "../../contracts/physical-codec.js";
import type {
  RecordReadRepresentation,
  RecordValidationResult,
} from "../../contracts/physical-codec.js";
import type {
  ResourceLimits,
  ResourceReservation,
  ResourceScope,
} from "../../../resources/resource-manager.js";
import { estimateBytes, ResourceExhaustedError } from "../../../resources/resource-manager.js";
import { sha256 } from "../../../integrity/integrity.js";

export interface PreparedRecordBinding {
  readonly descriptor?: RecordEncodingDescriptor;
  readonly reference?: RecordReadRepresentation;
  readonly layout?: unknown;
  readonly authenticatedReference?: string;
  readonly verifiedBytesDigest?: string;
  readonly validatedDocument?: DocumentRecord;
  readonly validationContext?: RecordDecodingContext;
  readonly preparationReservation?: ResourceReservation;
  readonly validationReservation?: ResourceReservation;
}

export interface PersistedRecordWrite {
  readonly sourceBytes: Uint8Array;
  readonly descriptor?: RecordEncodingDescriptor;
  readonly reference?: RecordReadRepresentation;
  readonly cacheKey: string;
  readonly workingBytes: number;
  readonly sourceDigest: string;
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
    const bounds = this.#codec.records.resourceBounds(estimated, encoding?.bytes),
      boundValues = Object.values(bounds);
    if (boundValues.some((value) => !Number.isSafeInteger(value) || value < 0))
      throw new TypeError("Codec returned invalid record resource bounds");
    const reservation = resources?.reserve({
      workingBytes:
        estimated * workingMultiplier +
        bounds.retainedBytes +
        bounds.preparationWorkingBytes +
        bounds.finalizationWorkingBytes,
    });
    let retained = false;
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
      const retainedBytes = this.#descriptorRetainedBytes(descriptor);
      if (retainedBytes > bounds.retainedBytes)
        throw new TypeError("Codec exceeded its declared retained record resource bound");
      reservation?.resize({ workingBytes: retainedBytes });
      this.bind(descriptor.bytes, descriptor, layout, reservation);
      retained = true;
      return descriptor;
    } finally {
      if (!retained) reservation?.release();
    }
  }

  bind(
    bytes: Uint8Array,
    descriptor: RecordEncodingDescriptor,
    layout?: unknown,
    preparationReservation?: ResourceReservation,
  ): void {
    this.#bindings.set(bytes, {
      descriptor,
      reference: {
        serializedSize: descriptor.serializedSize,
        integrity: descriptor.integrity,
        representation: descriptor.representation,
      },
      ...(layout === undefined ? {} : { layout }),
      ...(preparationReservation ? { preparationReservation } : {}),
    });
  }

  takePreparationReservation(bytes: Uint8Array): ResourceReservation | undefined {
    const binding = this.#bindings.get(bytes);
    if (!binding?.preparationReservation) return undefined;
    this.#bindings.set(bytes, { ...binding, preparationReservation: undefined });
    return binding.preparationReservation;
  }

  restorePreparationReservation(bytes: Uint8Array, reservation: ResourceReservation): void {
    const binding = this.#bindings.get(bytes);
    if (!binding) throw new Error("Prepared record binding was lost during staging");
    this.#bindings.set(bytes, { ...binding, preparationReservation: reservation });
  }

  retainedBytes(bytes: Uint8Array): number {
    const binding = this.#bindings.get(bytes);
    if (!binding?.descriptor) return bytes.buffer.byteLength;
    const arrays = [bytes, binding.descriptor.bytes, binding.descriptor.persistedBytes],
      buffers = new Set(arrays.map((array) => array.buffer));
    let size = [...buffers].reduce((total, buffer) => total + buffer.byteLength, 0);
    size += estimateBytes({
      representation: binding.descriptor.representation,
      integrity: binding.descriptor.integrity,
      layoutIdentity:
        binding.descriptor.representation.kind === "layout-bound"
          ? binding.descriptor.representation.layoutIdentity
          : binding.descriptor.representation.formatIdentity,
    });
    if (binding.validatedDocument)
      size += estimateBytes(binding.validatedDocument, Number.MAX_SAFE_INTEGER);
    return size;
  }

  bindReference(
    bytes: Uint8Array,
    reference: RecordReadRepresentation,
    layout?: unknown,
    authenticatedReference?: string,
  ): void {
    const current = this.#bindings.get(bytes);
    current?.validationReservation?.release();
    this.#bindings.set(bytes, {
      ...(current?.descriptor ? { descriptor: current.descriptor } : {}),
      reference,
      ...(layout === undefined ? {} : { layout }),
      ...(authenticatedReference === undefined ? {} : { authenticatedReference }),
      verifiedBytesDigest: sha256(bytes),
    });
  }

  bindVerifiedBytes(bytes: Uint8Array, authenticatedReference?: string): void {
    const current = this.#bindings.get(bytes);
    current?.validationReservation?.release();
    this.#bindings.set(bytes, {
      ...current,
      ...(authenticatedReference === undefined ? {} : { authenticatedReference }),
      verifiedBytesDigest: sha256(bytes),
    });
  }

  bindValidation(
    bytes: Uint8Array,
    validation: RecordValidationResult,
    context: RecordDecodingContext,
    reservation?: ResourceReservation,
  ): void {
    if (validation.kind !== "decoded-document") {
      reservation?.release();
      return;
    }
    const current = this.#bindings.get(bytes);
    if (!current || current.verifiedBytesDigest !== sha256(bytes))
      throw new Error("Record validation evidence is not bound to the verified bytes");
    current.validationReservation?.release();
    this.#bindings.set(bytes, {
      ...current,
      validatedDocument: validation.document,
      validationContext: context,
      ...(reservation ? { validationReservation: reservation } : {}),
    });
  }

  validate(bytes: Uint8Array, context: RecordDecodingContext, resources?: ResourceScope): void {
    const logicalBytes =
        context.limits?.logicalDocumentBytes ??
        this.#bindings.get(bytes)?.descriptor?.logicalSize ??
        bytes.byteLength,
      bounds = this.#codec.records.resourceBounds(logicalBytes, bytes.byteLength),
      reservation = resources?.reserve({ workingBytes: bounds.verificationWorkingBytes });
    let retained = false;
    try {
      const validation = this.#codec.records.validate(bytes, context);
      if (validation.kind === "decoded-document" && reservation) {
        const retainedBytes = estimateBytes(
          validation.document,
          bounds.verificationWorkingBytes,
          context.limits?.structuralDepth ?? 64,
        );
        reservation.resize({ workingBytes: retainedBytes });
        this.bindValidation(bytes, validation, context, reservation);
        retained = true;
      } else this.bindValidation(bytes, validation, context);
    } finally {
      if (!retained) reservation?.release();
    }
  }

  decode(
    bytes: Uint8Array,
    context: RecordDecodingContext,
    maximum: number,
    resources?: ResourceScope,
  ): DocumentRecord {
    const validated = this.takeValidatedDocument(bytes, context);
    if (validated) return validated;
    const bounds = this.#codec.records.resourceBounds(
        context.limits?.logicalDocumentBytes ?? maximum,
        bytes.byteLength,
      ),
      reservation = resources?.reserve({ workingBytes: bounds.decodingWorkingBytes });
    try {
      return this.#codec.records.decode(
        bytes,
        context.schema,
        context.layout,
        context.limits?.logicalDocumentBytes ?? maximum,
        context.reference,
      );
    } finally {
      reservation?.release();
    }
  }

  takeValidatedDocument(
    bytes: Uint8Array,
    context?: RecordDecodingContext,
  ): DocumentRecord | undefined {
    const current = this.#bindings.get(bytes);
    if (!current?.validatedDocument) return undefined;
    if (current.verifiedBytesDigest !== sha256(bytes))
      throw new Error("Verified record bytes changed after validation");
    if (context && !this.#sameDecodingContext(current.validationContext, context)) return undefined;
    current.validationReservation?.release();
    this.#bindings.set(bytes, {
      ...current,
      validatedDocument: undefined,
      validationReservation: undefined,
    });
    return current.validatedDocument;
  }

  #sameDecodingContext(
    validated: RecordDecodingContext | undefined,
    requested: RecordDecodingContext,
  ): boolean {
    if (!validated) return false;
    if (
      requested.authenticatedReference !== undefined &&
      requested.authenticatedReference !== validated.authenticatedReference
    )
      return false;
    if (
      requested.schema !== undefined &&
      JSON.stringify(requested.schema) !== JSON.stringify(validated.schema)
    )
      return false;
    if (requested.layout !== undefined) {
      const validatedLayoutIdentity =
          validated.layout !== undefined
            ? this.#codec.layouts?.identity(validated.layout)
            : undefined,
        requestedLayoutIdentity = this.#codec.layouts?.identity(requested.layout);
      if (validatedLayoutIdentity !== undefined && requestedLayoutIdentity !== undefined) {
        if (validatedLayoutIdentity !== requestedLayoutIdentity) return false;
      } else if (requested.layout !== validated.layout) return false;
    }
    if (
      requested.reference !== undefined &&
      JSON.stringify(requested.reference) !== JSON.stringify(validated.reference)
    )
      return false;
    if (
      requested.limits?.logicalDocumentBytes !== undefined &&
      requested.limits.logicalDocumentBytes !== validated.limits?.logicalDocumentBytes
    )
      return false;
    if (
      requested.limits?.persistedBytes !== undefined &&
      requested.limits.persistedBytes !== validated.limits?.persistedBytes
    )
      return false;
    if (
      requested.limits?.structuralBytes !== undefined &&
      requested.limits.structuralBytes !== validated.limits?.structuralBytes
    )
      return false;
    return true;
  }

  binding(bytes: Uint8Array): PreparedRecordBinding | undefined {
    return this.#bindings.get(bytes);
  }

  copy(bytes: Uint8Array): Uint8Array {
    const copy = new Uint8Array(bytes);
    const binding = this.#bindings.get(bytes);
    if (binding) {
      const { preparationReservation: _reservation, ...copied } = binding;
      this.#bindings.set(copy, copied);
    }
    return copy;
  }

  logicalSize(bytes: Uint8Array): number {
    return this.#bindings.get(bytes)?.descriptor?.logicalSize ?? bytes.byteLength;
  }

  write(bytes: Uint8Array, document: boolean, identity: string): PersistedRecordWrite {
    const binding = document ? this.#bindings.get(bytes) : undefined,
      descriptor = binding?.descriptor,
      reference = binding?.reference,
      sourceBytes = descriptor?.persistedBytes ?? bytes,
      sourceDigest = sha256(sourceBytes);
    const descriptorIdentity = reference
      ? JSON.stringify([reference.serializedSize, reference.integrity, reference.representation])
      : "opaque";

    return {
      sourceBytes,
      ...(descriptor ? { descriptor } : {}),
      ...(reference ? { reference } : {}),
      workingBytes:
        sourceBytes.byteLength +
        (descriptor ? 0 : this.#codec.records.finalizationWorkingBytes(sourceBytes)) +
        512,
      sourceDigest,
      cacheKey: `${identity}:${sourceDigest}:${sha256(new TextEncoder().encode(descriptorIdentity))}`,
    };
  }

  encodeWrite(write: PersistedRecordWrite, document: boolean): Uint8Array {
    if (sha256(write.sourceBytes) !== write.sourceDigest)
      throw new Error("Record write source changed after its plan was created");
    const finalized = write.descriptor
      ? write.sourceBytes
      : document
        ? this.#codec.records.finalize(write.sourceBytes)
        : write.sourceBytes;
    return new Uint8Array(finalized);
  }

  #descriptorRetainedBytes(descriptor: RecordEncodingDescriptor): number {
    const arrays = [descriptor.bytes, descriptor.persistedBytes],
      buffers = new Set(arrays.map((array) => array.buffer));
    return (
      [...buffers].reduce((total, buffer) => total + buffer.byteLength, 0) +
      estimateBytes({
        representation: descriptor.representation,
        integrity: descriptor.integrity,
        layoutIdentity:
          descriptor.representation.kind === "layout-bound"
            ? descriptor.representation.layoutIdentity
            : descriptor.representation.formatIdentity,
      })
    );
  }
}
