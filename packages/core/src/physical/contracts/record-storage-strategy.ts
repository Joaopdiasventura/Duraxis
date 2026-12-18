import type {
  DocumentRecord,
  CollectionDefinition,
} from "../../catalog/collection-schema-model.js";
import type { ResourceLimits, ResourceScope } from "../../resources/resource-manager.js";
import type { StorageRangeObject, StorageDriver } from "@duraxis/storage";
export interface RecordReadContext {
  readonly entity?: string;
  readonly storage: StorageDriver;
  readonly resources?: ResourceScope;
  readonly signal?: AbortSignal;
}

export interface RecordWritePlan {
  readonly cacheKey: string;
  readonly workingBytes?: number;
  encode(): Uint8Array;
  reference(bytes: Uint8Array): string;
}

export interface RecordFieldRange {
  readonly valueOffset?: number;
  readonly valueLength?: number;
  readonly field: string;
  readonly offset: number;
  readonly length: number;
  readonly digest: string;
}

export interface RecordProjection {
  readonly inlineFields?: readonly { readonly field: string; readonly value: unknown }[];
  readonly missingFields?: readonly string[];
  readonly logicalBytes: number;
  readonly recordBytes: number;
  readonly fields: readonly RecordFieldRange[];
  readonly cacheBytes: number;
}

export interface RecordProjectionRead {
  readonly range: { readonly offset: number; readonly length: number };
  readonly expectedDigest: string;
  readonly recordBytes: number;
  workingBytes(cached: boolean): number;
  decodeMetadata(response: StorageRangeObject): RecordProjection;
  validateFieldResponse(
    response: StorageRangeObject | undefined | null,
    range: { offset: number; length: number },
    version: string,
  ): StorageRangeObject;
  decodeField(bytes: Uint8Array, field: RecordFieldRange): unknown;
  decodeFields?(
    bytes: Uint8Array,
    fields: readonly RecordFieldRange[],
  ): ReadonlyMap<string, unknown>;
}

export interface RecordReadPlan {
  readonly maxBytes: number;
  readonly projection?: RecordProjectionRead;
}

export interface RecordStorageStrategy {
  workload?(entity: string): {
    samples: number;
    confidence: number;
    groups: readonly { fields: readonly string[] | undefined; weight: number }[];
  };
  policyForLayout?(
    reference: string,
    context?: RecordReadContext,
  ): Promise<"compact" | "grouped" | "selective">;
  observeRead?(
    entity: string,
    fields: readonly string[] | undefined,
    event: { requests: number; bytes: number; decodedBytes: number; cacheHits: number },
  ): void;
  estimateRead?(
    bytes: Uint8Array,
    fields?: readonly string[],
  ): { requests: number; bytes: number; decodedBytes: number };
  copyBytes(bytes: Uint8Array): Uint8Array;
  logicalBytes(bytes: Uint8Array): number;
  prepareDocument(
    document: DocumentRecord,
    schema: CollectionDefinition,
    previousLayout: string | undefined,
    limits: Readonly<ResourceLimits>,
    resources?: ResourceScope,
    signal?: AbortSignal,
    policy?: "compact" | "grouped" | "selective",
    encoding?: { readonly bytes: number; readonly depth: number },
  ): Promise<Uint8Array>;
  referencedLayouts?(reference: string): readonly string[];
  verifyStored?(reference: string, bytes: Uint8Array, context?: RecordReadContext): Promise<void>;
  assertConversionSupported(): void;
  decode(bytes: Uint8Array, maxBytes?: number): DocumentRecord;
  planWrite(bytes: Uint8Array, document: boolean): RecordWritePlan;
  planRead(
    reference: string,
    documentLimit: number,
    storageLimit: number,
    context?: RecordReadContext,
  ): RecordReadPlan | Promise<RecordReadPlan>;
  verifyReference(
    reference: string,
    bytes: Uint8Array,
    context?: RecordReadContext,
  ): void | Promise<void>;
}
