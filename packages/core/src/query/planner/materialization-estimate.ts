import { indexFields, type CollectionDefinition } from "../../catalog/collection-schema.js";
import type { LogicalQuery } from "../model/query.js";
import type { CollectionStatistics } from "../statistics/statistics.types.js";
import { fieldRequirements, type FieldRequirements } from "./field-requirements.js";
import { materializationCost, type MaterializationCost } from "./materialization-cost.js";
import type { ResolvedOptimizerOptions } from "./optimizer-options.js";
import type { PhysicalPlan } from "./physical-plan.js";

export interface MaterializationEstimate {
  readonly strategy:
    "none" | "index-only" | "full-document" | "projected-record" | "combined" | "adaptive";
  readonly reason: string;
  readonly requirements: readonly FieldRequirements[];
  readonly alternatives: readonly MaterializationCost[];
  readonly requestsPerDocument: number;
  readonly bytesPerDocument: number;
}

export function estimateMaterialization(
  plan: PhysicalPlan,
  query: LogicalQuery,
  catalog: ReadonlyMap<string, CollectionDefinition>,
  statistics: CollectionStatistics | undefined,
  options: ResolvedOptimizerOptions,
  segmented: boolean,
  ranges: boolean,
): MaterializationEstimate {
  const requirements = fieldRequirements(query, catalog);

  const required = requirements[0]!;

  const base = {
    requirements,
    alternatives: [],
    requestsPerDocument: 1,
    bytesPerDocument: statistics?.averageRecordBytes || 1024,
  };

  if (plan.access.type === "empty" || plan.limit === 0)
    return {
      ...base,
      strategy: "none",
      reason: "No records required",
      requestsPerDocument: 0,
      bytesPerDocument: 0,
    };

  if (plan.access.indexOnly)
    return {
      ...base,
      strategy: "index-only",
      reason: "Index coverage proves every execution field and relevant row is available",
      requestsPerDocument: 0,
      bytesPerDocument: 0,
    };

  if (
    !segmented ||
    !ranges ||
    required.requiresFullDocument ||
    options.materialization.strategy === "full-document"
  )
    return {
      ...base,
      strategy: "full-document",
      reason: required.requiresFullDocument
        ? "Complete entity required"
        : !segmented
          ? "Legacy records require complete verification"
          : !ranges
            ? "Driver has no authenticated native ranges"
            : "Complete-read policy",
    };

  if (!statistics)
    return {
      ...base,
      strategy: "adaptive",
      reason:
        "Execution compares authenticated record size, directory cost, required fields and cache state",
    };

  const access = plan.access;

  const available =
    plan.lateMaterialization && "index" in access
      ? new Set(
          indexFields(
            catalog.get(query.collection)!.indexes.find((i) => i.name === access.index)!,
          ).map((f) => f.field),
        )
      : new Set<string>();

  const missing = required.fields.filter((f) => !available.has(f));

  const directoryBytes =
    64 + statistics.fields.reduce((n, f) => n + 160 + Buffer.byteLength(f.field), 0);

  const fullBytes = base.bytesPerDocument + directoryBytes;

  const fieldBytes = missing.reduce(
    (n, field) => n + (statistics.fields.find((f) => f.field === field)?.averageBytes ?? 128),
    0,
  );

  const whole = materializationCost(
    "full-document",
    1,
    fullBytes,
    options.storageProfile,
    options.objective,
  );

  const projected = materializationCost(
    "projected-record",
    1 + Math.min(missing.length, options.materialization.maxRanges),
    directoryBytes + fieldBytes,
    options.storageProfile,
    options.objective,
  );

  const choose = projected.totalCost < whole.totalCost * (1 - options.minimumImprovement);
  const selected = choose ? projected : whole;

  return {
    requirements,
    alternatives: [whole, projected],
    requestsPerDocument: selected.storageRequests,
    bytesPerDocument: selected.physicalBytesRead,
    strategy: choose ? (available.size ? "combined" : "projected-record") : "full-document",
    reason: choose
      ? "Estimated field savings outweigh directory and additional dependent requests"
      : "Estimated complete-read cost is lower than directory plus field requests",
  };
}
