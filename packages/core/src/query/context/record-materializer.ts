import type { StorageKeyManager } from "../../security/storage-key-manager.js";
import {
  normalizePhysicalStorage,
  type PublicStorageContext,
} from "../../physical/public-boundary.js";
import type { StorageDriver } from "@duraxis/storage";
import { type DocumentRecord } from "../../catalog/collection-schema-model.js";
import type {
  RecordProjection,
  RecordFieldRange,
  RecordProjectionRead,
  RecordReadPlan,
} from "../../physical/contracts/record-storage-strategy.js";
import type { PhysicalStorageContext } from "../../physical/contracts/physical-storage-context.js";
import { ResourceExhaustedError, type ResourceScope } from "../../resources/resource-manager.js";
import type { ResolvedOptimizerOptions } from "../planner/optimizer-options.js";
import { materializationCost } from "../planner/materialization-cost.js";
import type { QueryContext } from "./query-context.js";

interface ProjectionEntry {
  readonly layout: RecordProjection;
  readonly version: string;
  readonly bytes: number;
}

interface ProjectionRange {
  readonly offset: number;
  readonly length: number;
  readonly fields: readonly RecordFieldRange[];
}

export class RecordMaterializer {
  private readonly cache = new Map<string, ProjectionEntry>();
  private readonly reservation;
  private bytes = 0;

  constructor(options: ResolvedOptimizerOptions, scope: ResourceScope);
  constructor(options: ResolvedOptimizerOptions, scope: ResourceScope);

  public constructor(
    private readonly options: ResolvedOptimizerOptions,
    scope: ResourceScope,
  ) {
    this.reservation = scope.reserve({});
  }

  public close(): void {
    this.cache.clear();
    this.bytes = 0;
    this.reservation.resize({});
  }

  read(
    ref: string,
    fields: readonly string[] | undefined,
    storage: StorageDriver,
    keys: StorageKeyManager,
    context: QueryContext,
    full: () => Promise<Uint8Array>,
    sizes?: readonly {
      readonly field: string;
      readonly averageBytes: number;
    }[],
  ): Promise<DocumentRecord>;
  read(
    ref: string,
    fields: readonly string[] | undefined,
    storage: StorageDriver,
    keys: PublicStorageContext,
    context: QueryContext,
    full: () => Promise<Uint8Array>,
    sizes?: readonly {
      readonly field: string;
      readonly averageBytes: number;
    }[],
    readPlan?: RecordReadPlan,
  ): Promise<DocumentRecord>;
  public async read(
    ref: string,
    fields: readonly string[] | undefined,
    storage: StorageDriver,
    keys: PublicStorageContext,
    context: QueryContext,
    full: () => Promise<Uint8Array>,
    sizes?: readonly { readonly field: string; readonly averageBytes: number }[],
    readPlan: RecordReadPlan | undefined = undefined,
  ): Promise<DocumentRecord> {
    const physicalKeys = normalizePhysicalStorage(keys);

    const complete = async (reason: string, fallback = false) => {
      context.metrics.fullDocumentReads++;

      if (fallback) context.metrics.materializationFallbacks++;

      const document = physicalKeys.physical.records.decode(
        await full(),
        context.limits.maxDocumentBytes,
      );

      context.metrics.fieldsDecoded += Object.keys(document).length;
      context.metrics.lastMaterializationReason = reason;

      return document;
    };

    const reference: RecordProjectionRead | undefined = (
      readPlan ??
      physicalKeys.physical.records.planRead(
        ref,
        context.limits.maxDocumentBytes,
        context.limits.maxStorageReadBytes,
      )
    ).projection;

    if (
      !fields ||
      !reference ||
      !storage.getRange ||
      !storage.capabilities?.authenticatedRanges ||
      this.options.materialization.strategy === "full-document"
    )
      return complete(
        !reference
          ? "JSON record requires complete verification"
          : !fields
            ? "complete entity or schema validation required"
            : "complete-read policy or driver capability",
      );

    if (storage.hasCached?.(ref)) return complete("verified complete record already cached");
    const cached = this.cache.get(ref);

    if (!cached) {
      const expectedFields = fields.reduce(
        (n, field) => n + (sizes?.find((s) => s.field === field)?.averageBytes ?? 128),
        0,
      );

      const projected = materializationCost(
        "projected-record",
        1 + Number(fields.length > 0),
        reference.range.length + expectedFields,
        this.options.storageProfile,
        this.options.objective,
      );

      const whole = materializationCost(
        "full-document",
        1,
        reference.recordBytes,
        this.options.storageProfile,
        this.options.objective,
      );

      if (projected.totalCost >= whole.totalCost * (1 - this.options.minimumImprovement))
        return complete("layout and extra requests outweigh estimated field savings");
    }

    const metadataLease = context.resources.reserve({
      workingBytes: reference.workingBytes(Boolean(cached)),
    });

    try {
      const maximum = this.options.materialization.maxRanges;

      let layout: RecordProjection, version: string;

      if (cached) {
        context.metrics.directoryCacheHits++;

        this.cache.delete(ref);
        this.cache.set(ref, cached);

        ({ layout, version } = cached);
      } else {
        const head = await storage.getRange(ref, reference.range, {
          expectedDigest: reference.expectedDigest,
          maxBytes: Math.min(reference.range.length, context.limits.maxStorageReadBytes),
          signal: context.signal,
        });

        if (!head) throw new Error("Missing immutable record directory");

        context.assertActive();

        layout = reference.decodeMetadata(head);
        version = head.version;

        context.metrics.directoryReads++;
        context.metrics.projectedPhysicalBytesRead += head.physicalBytesRead;
        context.metrics.rangeRequests++;

        const bytes = layout.cacheBytes + ref.length * 2 + version.length * 2 + 128;

        if (bytes <= this.options.materialization.directoryCacheBytes) {
          while (
            this.bytes + bytes > this.options.materialization.directoryCacheBytes ||
            this.cache.size >= 1024
          ) {
            const oldest = this.cache.keys().next().value!;

            this.bytes -= this.cache.get(oldest)!.bytes;
            this.cache.delete(oldest);
          }

          this.reservation.resize({ workingBytes: this.bytes + bytes });
          this.cache.set(ref, { layout, version, bytes });

          this.bytes += bytes;
        }
      }

      if (layout.logicalBytes > context.limits.maxDocumentBytes)
        throw new ResourceExhaustedError("documentBytes", context.limits.maxDocumentBytes);

      const wanted = new Set(fields);
      const selected = layout.fields.filter((f) => wanted.has(f.field));

      let ranges: ProjectionRange[] = selected.map((f) => ({
        offset: f.offset,
        length: f.length,
        fields: [f],
      }));

      const profile = this.options.storageProfile;

      const merged: ProjectionRange[] = [];

      for (const range of ranges) {
        const previous = merged.at(-1);

        const gap = previous ? range.offset - previous.offset - previous.length : Infinity;

        if (
          previous &&
          materializationCost("projected-record", 0, gap, profile, this.options.objective)
            .totalCost <=
            materializationCost("projected-record", 1, 0, profile, this.options.objective).totalCost
        ) {
          merged[merged.length - 1] = {
            offset: previous.offset,
            length: range.offset + range.length - previous.offset,
            fields: [...previous.fields, ...range.fields],
          };
        } else merged.push(range);
      }

      ranges = merged;

      const selectedBytes = ranges.reduce((n, r) => n + r.length, 0);
      const selective = materializationCost(
        "projected-record",
        ranges.length,
        selectedBytes,
        profile,
        this.options.objective,
      );

      const fullCost = materializationCost(
        "full-document",
        1,
        layout.recordBytes,
        profile,
        this.options.objective,
      );

      if (
        ranges.length > maximum ||
        selective.totalCost >= fullCost.totalCost * (1 - this.options.minimumImprovement)
      )
        return complete(
          ranges.length > maximum
            ? "range budget exceeded"
            : "complete read has lower total estimated cost after layout discovery",
          true,
        );

      const result: DocumentRecord = {};
      const lease = context.resources.reserve({ workingBytes: selectedBytes * 3 + 256 });

      try {
        for (const range of ranges) {
          context.assertActive();

          const read = await storage.getRange(
            ref,
            { offset: range.offset, length: range.length },
            {
              segments: range.fields.map((f) => ({
                offset: f.offset - range.offset,
                length: f.length,
                digest: f.digest,
              })),
              expectedVersion: version,
              maxBytes: Math.min(context.limits.maxStorageReadBytes, range.length),
              signal: context.signal,
            },
          );

          const verified = reference.validateFieldResponse(read, range, version);

          context.metrics.rangeRequests++;
          context.metrics.projectedPhysicalBytesRead += verified.physicalBytesRead;

          context.metrics.coalescedBytes +=
            range.length - range.fields.reduce((n, f) => n + f.length, 0);

          for (const field of range.fields) {
            const offset = field.offset - range.offset;
            const data = verified.data.subarray(offset, offset + field.length);

            Object.defineProperty(result, field.field, {
              value: reference.decodeField(data, field),
              enumerable: true,
              writable: true,
              configurable: true,
            });

            context.metrics.fieldsDecoded++;
          }
        }

        context.metrics.projectedDocumentReads++;
        context.metrics.lastMaterializationReason =
          "selected fields have lower estimated total cost";

        return result;
      } finally {
        lease.release();
      }
    } finally {
      metadataLease.release();
    }
  }
}
