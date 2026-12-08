export type OptimizerStrategy = "rule-based" | "cost-based" | "shadow";
export type OptimizationObjective =
  "balanced" | "latency" | "throughput" | "memory" | "monetary-cost";

export interface StorageCostProfile {
  readonly requestCost: number;
  readonly sequentialReadCost: number;
  readonly randomReadCost: number;
  readonly readByteCost: number;
  readonly cpuUnitCost: number;
  readonly effectiveReadConcurrency: number;
  readonly pageBytes: number;
  readonly entriesPerPage: number;
  readonly requestPriceUsd?: number;
  readonly transferPricePerGbUsd?: number;
  readonly monetaryUnitUsd?: number;
}

export const STORAGE_COST_PROFILES: Readonly<
  Record<"memory" | "disk" | "s3", Readonly<StorageCostProfile>>
> = Object.freeze({
  memory: Object.freeze({
    requestCost: 0.02,
    sequentialReadCost: 0.01,
    randomReadCost: 0.02,
    readByteCost: 1 / (16 * 1024 * 1024),
    cpuUnitCost: 0.001,
    effectiveReadConcurrency: 1,
    pageBytes: 16384,
    entriesPerPage: 64,
  }),
  disk: Object.freeze({
    requestCost: 1,
    sequentialReadCost: 0.2,
    randomReadCost: 1,
    readByteCost: 1 / (1024 * 1024),
    cpuUnitCost: 0.001,
    effectiveReadConcurrency: 4,
    pageBytes: 16384,
    entriesPerPage: 64,
  }),
  s3: Object.freeze({
    requestCost: 10,
    sequentialReadCost: 1,
    randomReadCost: 2,
    readByteCost: 1 / (256 * 1024),
    cpuUnitCost: 0.001,
    effectiveReadConcurrency: 8,
    pageBytes: 16384,
    entriesPerPage: 64,
  }),
});

export interface OptimizerOptions {
  readonly strategy?: OptimizerStrategy;
  readonly objective?: OptimizationObjective;
  readonly storageProfile?: "memory" | "disk" | "s3" | StorageCostProfile;
  readonly maxCandidates?: number;
  readonly maxPlanningWork?: number;
  readonly maxPlanningBytes?: number;
  readonly maxStatisticsBytes?: number;
}

export interface ResolvedOptimizerOptions {
  readonly strategy: OptimizerStrategy;
  readonly objective: OptimizationObjective;
  readonly storageProfile: Readonly<StorageCostProfile>;
  readonly maxCandidates: number;
  readonly maxPlanningWork: number;
  readonly maxPlanningBytes: number;
  readonly maxStatisticsBytes: number;
}

export function resolveOptimizerOptions(options: OptimizerOptions = {}): ResolvedOptimizerOptions {
  if ("materialization" in options)
    throw new TypeError(
      "Physical materialization policies are unsupported in the existing-operator optimizer rollout",
    );

  const strategy = options.strategy ?? "rule-based";
  const objective = options.objective ?? "balanced";

  if (
    !["rule-based", "cost-based", "shadow"].includes(strategy) ||
    !["balanced", "latency", "throughput", "memory", "monetary-cost"].includes(objective)
  )
    throw new TypeError("Invalid optimizer strategy or objective");

  const requested = options.storageProfile ?? "disk";

  const profile = typeof requested === "string" ? STORAGE_COST_PROFILES[requested] : requested;

  if (
    !profile ||
    !["requestCost", "sequentialReadCost", "randomReadCost", "readByteCost", "cpuUnitCost"].every(
      (key) => {
        const value = Reflect.get(profile, key);
        return typeof value === "number" && Number.isFinite(value) && value >= 0;
      },
    ) ||
    ![profile.effectiveReadConcurrency, profile.pageBytes, profile.entriesPerPage].every(
      (v) => Number.isSafeInteger(v) && v >= 1,
    ) ||
    [profile.requestPriceUsd, profile.transferPricePerGbUsd, profile.monetaryUnitUsd].some(
      (v) => v !== undefined && (!Number.isFinite(v) || v < 0),
    )
  )
    throw new TypeError("Invalid optimizer storage cost profile");

  if (
    objective === "monetary-cost" &&
    (profile.requestPriceUsd === undefined ||
      profile.transferPricePerGbUsd === undefined ||
      !profile.monetaryUnitUsd)
  )
    throw new TypeError(
      "Monetary optimization requires configured request/transfer prices and a positive monetaryUnitUsd",
    );

  const limits = {
    maxCandidates: options.maxCandidates ?? 32,
    maxPlanningWork: options.maxPlanningWork ?? 16384,
    maxPlanningBytes: options.maxPlanningBytes ?? 1024 * 1024,
    maxStatisticsBytes: options.maxStatisticsBytes ?? 1024 * 1024,
  };

  if (
    !Object.values(limits).every((v) => Number.isSafeInteger(v) && v > 0) ||
    limits.maxCandidates > 1024
  )
    throw new RangeError("Invalid optimizer budgets");

  return Object.freeze({
    strategy,
    objective,
    storageProfile: Object.freeze({ ...profile }),
    ...limits,
  });
}
