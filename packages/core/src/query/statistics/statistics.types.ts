import type { IndexScalar } from "../../catalog/collection-schema.js";

export interface FieldStatistics {
  readonly field: string;
  readonly averageBytes: number;
  readonly nullFraction: number;
  readonly missingFraction: number;
  readonly distinctValues: number;
  readonly distinctValuesExact: boolean;
  readonly valueCounts: readonly { readonly value: IndexScalar; readonly count: number }[];
}

export interface IndexStatistics {
  readonly index: string;
  readonly entryCount: number;
  readonly distinctPrefixes: readonly number[];
  readonly distinctPrefixesExact: readonly boolean[];
  readonly averageEntryBytes: number;
}

export interface CollectionStatistics {
  readonly collection: string;
  readonly schemaSignature: string;
  readonly generation: string;
  readonly recordCount: number;
  readonly totalRecordBytes: number;
  readonly averageRecordBytes: number;
  readonly sampleSize: number;
  readonly confidence: number;
  readonly fields: readonly FieldStatistics[];
  readonly indexes: readonly IndexStatistics[];
}

export interface AnalyzeOptions {
  readonly maxRecords?: number;
  readonly maxBytes?: number;
  readonly maxDistinctValues?: number;
  readonly signal?: AbortSignal;
}
