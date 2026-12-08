import { indexFields } from "../../catalog/collection-schema.js";
import type { PhysicalPlan } from "./physical-plan.js";
import type { PlanningContext } from "./query-planner.js";
import type { FieldRequirements } from "./field-requirements.js";
import { materializationCost } from "./materialization-cost.js";
import type { JoinCostEstimate } from "./cost-model.js";

export function estimateJoinWork(
  plan: PhysicalPlan,
  inputRows: number,
  context: PlanningContext,
  requirements: readonly FieldRequirements[],
) {
  let rows = inputRows,
    requests = 0,
    bytes = 0,
    cpu = 0,
    memory = 0,
    lookups = 0;

  const profile = context.options.storageProfile;
  const details: JoinCostEstimate[] = [];

  for (const join of plan.joins ?? []) {
    const stats = context.collectionStatistics?.get(join.collection);
    const schema = context.catalog.get(join.collection)!;

    const index = schema.indexes.find((i) => i.name === join.index);
    const summary = stats?.indexes.find((i) => i.index === join.index);

    const population = stats?.recordCount ?? 1000;
    const ndv = Math.max(
      1,
      summary?.distinctPrefixes[Math.max(0, join.keys.length - 1)] ?? Math.sqrt(population),
    );

    const fanout =
      index?.unique && indexFields(index).length === join.keys.length
        ? 1
        : Math.max(0, (summary?.entryCount ?? population) / ndv);

    const unique = Math.min(rows, ndv);
    const calls = unique <= join.cacheEntries ? unique : rows;

    const height = Math.max(
      1,
      Math.ceil(Math.log2(population + 1) / Math.log2(Math.max(2, profile.entriesPerPage))),
    );

    const targetRows = calls * fanout;

    const fields = requirements.find((r) => r.alias === join.alias);

    const fullBytes = stats?.averageRecordBytes || 1024;

    const projectedBytes =
      fields?.fields.reduce(
        (n, f) => n + (stats?.fields.find((s) => s.field === f)?.averageBytes ?? 128),
        0,
      ) ?? fullBytes;

    const directory = 64 + (stats?.fields.length ?? 4) * 160;

    const rangeRequests =
      1 + Math.min(fields?.fields.length ?? 1, context.options.materialization.maxRanges);

    const whole = materializationCost(
      "full-document",
      1,
      fullBytes + directory,
      profile,
      context.options.objective,
    );

    const selective = materializationCost(
      "projected-record",
      rangeRequests,
      projectedBytes + directory,
      profile,
      context.options.objective,
    );

    const partial =
      context.recordFormat === 2 &&
      context.authenticatedRanges &&
      !fields?.requiresFullDocument &&
      context.options.materialization.strategy !== "full-document" &&
      selective.totalCost < whole.totalCost * (1 - context.options.minimumImprovement);

    const documentBytes = join.indexOnly
      ? 0
      : partial
        ? selective.physicalBytesRead
        : whole.physicalBytesRead;

    const pages =
      calls * height +
      Math.ceil((targetRows * (summary?.averageEntryBytes ?? 128)) / profile.pageBytes);

    details.push({
      alias: join.alias,
      inputRows: rows,
      fanout,
      targetLookups: calls,
      storageRequests: pages + (join.indexOnly ? 0 : targetRows * (partial ? rangeRequests : 1)),
      physicalBytesRead: pages * profile.pageBytes + targetRows * documentBytes,
      confidence: stats?.confidence ?? 0.2,
    });

    requests += pages + (join.indexOnly ? 0 : targetRows * (partial ? rangeRequests : 1));

    bytes += pages * profile.pageBytes + targetRows * documentBytes;

    lookups += calls;

    cpu += targetRows * (1 + documentBytes / 64);

    memory = Math.max(
      memory,
      Math.min(join.batchSize, rows) * Math.max(1, fanout) * (documentBytes + 128) * 2 +
        Math.min(join.cacheEntries, unique) * 128,
    );

    rows *= join.type === "left" ? Math.max(1, fanout) : fanout;
  }

  return { rows, requests, bytes, cpu, memory, lookups, details };
}
