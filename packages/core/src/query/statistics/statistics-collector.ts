import {
  collectionSchemaSignature,
  fieldDefinition,
  indexedValue,
  indexFields,
  type IndexScalar,
} from "../../catalog/collection-schema.js";
import { encodeCompositeKey, encodeScalar } from "../../indexes/index-key.js";
import { ResourceExhaustedError } from "../../resources/resource-manager.js";
import type { QueryContext } from "../context/query-context.js";
import type { AnalyzeOptions, CollectionStatistics } from "./statistics.types.js";

export async function collectStatistics(
  context: QueryContext,
  collection: string,
  options: AnalyzeOptions,
): Promise<CollectionStatistics> {
  const schema = context.catalog.get(collection);

  if (!schema) throw new Error(`Unknown collection: ${collection}`);

  const maxRecords = options.maxRecords ?? 10000;
  const maxBytes =
    options.maxBytes ?? Math.min(context.limits.maxQueryWorkingBytes, 16 * 1024 * 1024);

  const maxDistinct = options.maxDistinctValues ?? 64;

  if (
    ![maxRecords, maxBytes, maxDistinct].every((n) => Number.isSafeInteger(n) && n > 0) ||
    maxDistinct > 1024
  )
    throw new RangeError("Invalid statistics analysis limits");

  const fields = Object.keys(schema.fields ?? {});

  if (fields.length > 256 || schema.indexes.length > 128)
    throw new ResourceExhaustedError("statisticsSchemaEntries", 256);

  const state = fields.map((field) => ({
    field,
    bytes: 0,
    nulls: 0,
    missing: 0,
    counts: new Map<string, { value: IndexScalar; count: number }>(),
    exact: true,
  }));

  const indexes = schema.indexes.map((index) => ({
    index,
    count: 0,
    bytes: 0,
    prefixes: indexFields(index).map(() => ({ values: new Set<string>(), exact: true })),
  }));

  let count = 0,
    total = 0,
    working = 4096 + fields.length * 256 + indexes.length * 256;

  const scope = context.resources.child({ workingBytes: context.limits.maxQueryWorkingBytes });

  try {
    const reservation = scope.reserve({ workingBytes: working });

    for await (const row of context.scanCollection(collection, { signal: options.signal })) {
      options.signal?.throwIfAborted();
      context.assertActive();

      if (++count > maxRecords) throw new ResourceExhaustedError("statisticsRecords", maxRecords);

      total += Buffer.byteLength(JSON.stringify(row.document));

      if (context.metrics.storageBytes > maxBytes || total > maxBytes)
        throw new ResourceExhaustedError("statisticsReadBytes", maxBytes);

      for (const field of state) {
        const definition = fieldDefinition(schema, field.field);
        const present = definition?.primary || Object.hasOwn(row.document, field.field);

        if (!present) {
          field.missing++;
          continue;
        }

        const value = definition?.primary ? row.id : row.document[field.field];

        field.bytes += Buffer.byteLength(JSON.stringify(value));

        if (value === null) field.nulls++;
        if (definition?.type === "json") continue;

        const scalar = indexedValue(row.document, field.field, definition, row.id);

        if (scalar === undefined) continue;

        if (typeof scalar === "string" && scalar.length > 128) {
          field.exact = false;
          continue;
        }

        const key = Buffer.from(encodeScalar(scalar)).toString("hex");

        if (key.length > 512) {
          field.exact = false;
          continue;
        }

        const existing = field.counts.get(key);

        if (existing) existing.count++;
        else if (field.counts.size < maxDistinct) {
          working += key.length * 2 + (typeof scalar === "string" ? scalar.length * 2 : 16) + 160;

          reservation.resize({ workingBytes: working });
          field.counts.set(key, { value: scalar, count: 1 });
        } else field.exact = false;
      }

      for (const index of indexes) {
        const parts = indexFields(index.index);

        const values = parts.map((part) =>
          indexedValue(row.document, part.field, fieldDefinition(schema, part.field), row.id),
        );

        if (values.some((v) => v === undefined)) continue;

        const scalars = values.filter((v): v is IndexScalar => v !== undefined);

        index.count++;
        index.bytes +=
          encodeCompositeKey(scalars.map((value, i) => ({ value, order: parts[i]!.order })))
            .byteLength +
          encodeScalar(row.id).byteLength +
          32;

        for (let i = 0; i < scalars.length; i++) {
          const prefix = index.prefixes[i]!;

          const key = Buffer.from(
            encodeCompositeKey(
              scalars.slice(0, i + 1).map((value, j) => ({ value, order: parts[j]!.order })),
            ),
          ).toString("hex");

          if (prefix.values.has(key)) continue;

          if (prefix.values.size < maxDistinct) {
            working += key.length * 2 + 80;

            reservation.resize({ workingBytes: working });
            prefix.values.add(key);
          } else prefix.exact = false;
        }
      }
    }

    options.signal?.throwIfAborted();
    context.assertActive();

    return {
      collection,
      schemaSignature: collectionSchemaSignature(schema) ?? "",
      generation: context.snapshot.manifest.transactionId,
      recordCount: count,
      totalRecordBytes: total,
      averageRecordBytes: count ? total / count : 0,
      sampleSize: count,
      confidence: 1,
      fields: state.map((s) => ({
        field: s.field,
        averageBytes: count ? s.bytes / count : 0,
        nullFraction: count ? s.nulls / count : 0,
        missingFraction: count ? s.missing / count : 0,
        distinctValues: s.counts.size,
        distinctValuesExact: s.exact,
        valueCounts: [...s.counts.values()],
      })),
      indexes: indexes.map((s) => ({
        index: s.index.name,
        entryCount: s.count,
        distinctPrefixes: s.prefixes.map((p) => p.values.size),
        distinctPrefixesExact: s.prefixes.map((p) => p.exact),
        averageEntryBytes: s.count ? s.bytes / s.count : 0,
      })),
    };
  } finally {
    scope.close();
  }
}
