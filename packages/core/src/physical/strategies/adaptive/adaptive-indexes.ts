import type { IndexStorageStrategy } from "../../contracts/index-storage-strategy.js";
import type { AdaptiveIndexOptions } from "../../physical-storage-options.js";
import {
  STORAGE_COST_PROFILES,
  type OptimizationObjective,
  type StorageCostProfile,
} from "../../../query/planner/optimizer-options.js";
import { createBinaryIndexes } from "./indexes.js";
import { decodePagePolicy, encodePagePolicy, rootPolicy } from "./page-policy.js";
import { choosePhysicalDesign, type PhysicalDecision } from "./physical-design-optimizer.js";
import type { PhysicalObservations } from "./workload.js";
import { digest } from "./binary.js";

export function createAdaptiveIndexes(
  options: AdaptiveIndexOptions = {},
  profile: StorageCostProfile = STORAGE_COST_PROFILES.disk,
  objective: OptimizationObjective = "balanced",
  report?: (name: string, decision: PhysicalDecision) => void,
  name = "coordination",
  observe?: (
    name: string,
    event: Parameters<NonNullable<IndexStorageStrategy["observe"]>>[0],
  ) => void,
  statistics?: (name: string) => Readonly<PhysicalObservations>,
): IndexStorageStrategy {
  const defaults = options;

  options = { ...options, ...options.overrides?.[name] };

  if (
    (options.policy !== undefined && !["fixed", "adaptive"].includes(options.policy)) ||
    (options.maintenance && options.maintenance.mode !== "manual")
  )
    throw new Error("Unsupported APSE index maintenance/policy");

  const min = options.pageBytes?.min ?? 4096,
    max = options.pageBytes?.max ?? 262144,
    target = options.pageBytes?.target ?? Math.min(max, Math.max(min, 16384));

  if (
    ![min, max, target].every(
      (value) => Number.isSafeInteger(value) && value >= 256 && value <= 1024 * 1024,
    ) ||
    min > target ||
    target > max
  )
    throw new Error("Invalid APSE page byte limits");

  const policy = decodePagePolicy(
    encodePagePolicy({
      maxKeys: options.maxEntries ?? 4096,
      maxNodeBytes: target,
      leafBytes: options.leafBytes ?? target,
      internalBytes: options.internalBytes ?? target,
      targetOccupancy: options.targetOccupancy ?? 0.75,
    }),
  );

  const base = createBinaryIndexes(policy);

  return {
    ...base,
    validateNodePolicy(reference, node) {
      const policy = rootPolicy(reference),
        identity = Buffer.from(encodePagePolicy(policy));

      if (node.keys.length > policy.maxKeys || base.pages.measure(node) > policy.maxNodeBytes)
        throw new Error("APSE page exceeds authenticated policy");

      if (
        node.type === "internal" &&
        node.children.some(
          (child) => !identity.equals(Buffer.from(encodePagePolicy(rootPolicy(child)))),
        )
      )
        throw new Error("Mixed APSE page policies in one tree");
    },
    withPolicy(requested) {
      return createBinaryIndexes(decodePagePolicy(encodePagePolicy(requested)));
    },
    planReorganization(root, candidate, input) {
      const current = rootPolicy(root),
        observed = statistics?.(name),
        samples = observed?.samples ?? 0;

      if (candidate.maxNodeBytes < min || candidate.maxNodeBytes > max)
        throw new RangeError("Reorganization policy exceeds configured page limits");

      const decision = choosePhysicalDesign(
        [current, decodePagePolicy(encodePagePolicy(candidate))],
        {
          samples,
          confidence: Math.min(0.95, samples / 128),
          entries: input.entries,
          entryBytes: input.entryBytes,
          ...(observed?.sizeSamples ? { keyBytes: observed.keyBytes } : {}),
          pointReads: observed?.pointReads ?? 0,
          rangeRows: observed?.rangeRows ?? 0,
          writes: observed?.writes ?? 0,
          cacheHitRate:
            observed && observed.cacheHits + observed.cacheMisses
              ? observed.cacheHits / (observed.cacheHits + observed.cacheMisses)
              : 0,
          horizonOperations: input.horizon,
          ...(input.horizonMonths === undefined ? {} : { horizonMonths: input.horizonMonths }),
          maintenanceBytes: input.maintenanceBytes,
        },
        profile,
        objective,
        {
          current: Buffer.from(digest(encodePagePolicy(current))).toString("hex"),
          elapsedMs: input.elapsedMs,
          maintenanceBudgetBytes: input.maxBytes,
          writeRequestPriceUsd: profile.writeRequestPriceUsd,
        },
      );

      report?.(name, decision);

      return { approved: decision.reorganize, policy: decision.policy, reason: decision.reason };
    },
    observe(event) {
      observe?.(name, event);
    },
    forIndex(index) {
      const override = defaults.overrides?.[index];

      return createAdaptiveIndexes(
        { ...defaults, ...override, overrides: undefined },
        profile,
        objective,
        report,
        index,
        observe,
        statistics,
      );
    },
    forRoot(root, entryBytes = 128) {
      if (root) return createBinaryIndexes(rootPolicy(root));

      const candidates = [policy];

      if (options.policy === "adaptive")
        for (const size of [min, max])
          if (size !== target)
            candidates.push(
              decodePagePolicy(
                encodePagePolicy({
                  ...policy,
                  maxNodeBytes: size,
                  leafBytes: Math.min(size, options.leafBytes ?? size),
                  internalBytes: Math.min(size, options.internalBytes ?? size),
                }),
              ),
            );

      const decision = choosePhysicalDesign(
        candidates,
        {
          samples: 0,
          confidence: 0,
          entries: 1,
          entryBytes,
          pointReads: 1,
          rangeRows: 0,
          writes: 1,
          cacheHitRate: 0,
          horizonOperations: 10000,
          maintenanceBytes: 0,
        },
        profile,
        objective,
      );
      report?.(name, decision);
      return createBinaryIndexes(decision.policy);
    },
  };
}
