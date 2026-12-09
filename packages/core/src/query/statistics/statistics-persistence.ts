import {
  collectionSchemaSignature,
  type CollectionDefinition,
} from "../../catalog/collection-schema.js";
import { sha256 } from "../../integrity/integrity.js";
import type { CollectionStatistics, FieldStatistics, IndexStatistics } from "./statistics.types.js";

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

// Advisory lifecycle only; this does not change any database persistence contract.
export interface PersistedStatistics extends CollectionStatistics {
  readonly lifecycle?: {
    readonly baseConfidence: number;
    readonly baseExact: boolean;
    readonly mutations: number;
    readonly puts: number;
    readonly deletes: number;
    readonly unknown: boolean;
  };
}

export function encodeStatistics(statistics: readonly PersistedStatistics[]): Uint8Array {
  const payload = {
    identity: "duraxis.query-statistics",
    format: 1,
    entries: statistics.map((s) => ({
      ...s,
      schemaSignature: sha256(Buffer.from(s.schemaSignature)),
      confidence: Math.min(s.confidence, 0.6),
      fields: s.fields.map((f) => ({ ...f, distinctValuesExact: false, valueCounts: [] })),
    })),
  };

  return Buffer.from(
    JSON.stringify({ ...payload, checksum: sha256(Buffer.from(JSON.stringify(payload))) }),
  );
}

export function decodeStatistics(
  bytes: Uint8Array,
  catalog: ReadonlyMap<string, CollectionDefinition>,
): readonly PersistedStatistics[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return [];
    throw error;
  }

  if (
    !record(parsed) ||
    parsed.identity !== "duraxis.query-statistics" ||
    parsed.format !== 1 ||
    !Array.isArray(parsed.entries) ||
    parsed.entries.length > 1024 ||
    typeof parsed.checksum !== "string" ||
    sha256(
      Buffer.from(
        JSON.stringify({
          identity: parsed.identity,
          format: parsed.format,
          entries: parsed.entries,
        }),
      ),
    ) !== parsed.checksum
  )
    return [];

  const result: PersistedStatistics[] = [];

  for (const item of parsed.entries) {
    if (
      !record(item) ||
      typeof item.collection !== "string" ||
      typeof item.schemaSignature !== "string" ||
      typeof item.generation !== "string" ||
      !numeric(item.recordCount) ||
      !Number.isSafeInteger(item.recordCount) ||
      !numeric(item.averageRecordBytes) ||
      !numeric(item.totalRecordBytes) ||
      !numeric(item.sampleSize) ||
      !Number.isSafeInteger(item.sampleSize) ||
      !numeric(item.confidence) ||
      item.confidence > 1 ||
      !Array.isArray(item.fields) ||
      item.fields.length > 256 ||
      !Array.isArray(item.indexes) ||
      item.indexes.length > 128
    )
      continue;

    const signature = collectionSchemaSignature(catalog.get(item.collection));

    if (!signature || sha256(Buffer.from(signature)) !== item.schemaSignature) continue;

    const fields: FieldStatistics[] = [],
      indexes: IndexStatistics[] = [];

    let invalid = false;

    for (const field of item.fields) {
      if (
        !record(field) ||
        typeof field.field !== "string" ||
        !numeric(field.averageBytes) ||
        !numeric(field.nullFraction) ||
        !numeric(field.missingFraction) ||
        field.nullFraction + field.missingFraction > 1 ||
        !numeric(field.distinctValues)
      ) {
        invalid = true;
        break;
      }

      fields.push({
        field: field.field,
        averageBytes: field.averageBytes,
        nullFraction: field.nullFraction,
        missingFraction: field.missingFraction,
        distinctValues: field.distinctValues,
        distinctValuesExact: false,
        valueCounts: [],
      });
    }

    for (const index of item.indexes) {
      if (
        !record(index) ||
        typeof index.index !== "string" ||
        !numeric(index.entryCount) ||
        !numeric(index.averageEntryBytes) ||
        !Array.isArray(index.distinctPrefixes) ||
        index.distinctPrefixes.length > 64 ||
        !index.distinctPrefixes.every(numeric)
      ) {
        invalid = true;
        break;
      }

      indexes.push({
        index: index.index,
        entryCount: index.entryCount,
        averageEntryBytes: index.averageEntryBytes,
        distinctPrefixes: index.distinctPrefixes.filter(numeric),
        distinctPrefixesExact: index.distinctPrefixes.map(() => false),
      });
    }

    if (invalid) continue;

    const saved = item.lifecycle;

    if (
      saved !== undefined &&
      (!record(saved) ||
        !numeric(saved.baseConfidence) ||
        saved.baseConfidence > 1 ||
        typeof saved.baseExact !== "boolean" ||
        typeof saved.unknown !== "boolean" ||
        ![saved.mutations, saved.puts, saved.deletes].every(
          (v) => numeric(v) && Number.isSafeInteger(v),
        ) ||
        (saved.puts as number) + (saved.deletes as number) > (saved.mutations as number) ||
        (!saved.unknown && (saved.puts as number) + (saved.deletes as number) !== saved.mutations))
    )
      continue;

    if (
      [item.mutationCount, item.revision, item.analyzedAt].some(
        (v) => v !== undefined && (!numeric(v) || !Number.isSafeInteger(v)),
      )
    )
      continue;

    if (item.analyzedGeneration !== undefined && typeof item.analyzedGeneration !== "string")
      continue;

    result.push({
      lifecycle:
        saved === undefined
          ? undefined
          : {
              baseConfidence: (saved as Record<string, unknown>).baseConfidence as number,
              baseExact: (saved as Record<string, unknown>).baseExact as boolean,
              mutations: (saved as Record<string, unknown>).mutations as number,
              puts: (saved as Record<string, unknown>).puts as number,
              deletes: (saved as Record<string, unknown>).deletes as number,
              unknown: (saved as Record<string, unknown>).unknown as boolean,
            },
      analyzedGeneration: item.analyzedGeneration as string | undefined,
      mutationCount: item.mutationCount as number | undefined,
      revision: item.revision as number | undefined,
      collection: item.collection,
      schemaSignature: signature,
      generation: item.generation,
      recordCount: item.recordCount,
      averageRecordBytes: item.averageRecordBytes,
      totalRecordBytes: item.totalRecordBytes,
      sampleSize: item.sampleSize,
      confidence: Math.min(0.6, item.confidence),
      recordCountExact: item.recordCountExact === true,
      analyzedAt: numeric(item.analyzedAt) ? item.analyzedAt : 0,
      fields,
      indexes,
    });
  }

  return result;
}
