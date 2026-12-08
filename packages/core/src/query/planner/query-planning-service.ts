import type { ResourceScope } from "../../resources/resource-manager.js";
import type { QueryContext } from "../context/query-context.js";
import type { LogicalQuery } from "../model/query.js";
import { StatisticsCatalog } from "../statistics/statistics-catalog.js";
import type { CollectionStatistics } from "../statistics/statistics.types.js";
import { CostBasedPlanner } from "./cost-based-planner.js";
import { resolveOptimizerOptions, type OptimizerOptions } from "./optimizer-options.js";
import { planningContext } from "./query-planner.js";
import type { PhysicalPlan } from "./physical-plan.js";
import { RuleBasedPlanner } from "./rule-based-planner.js";

export class QueryPlanningService {
  public readonly options;
  private readonly statistics: StatisticsCatalog;
  private readonly planner = new CostBasedPlanner();
  private readonly baseline = new RuleBasedPlanner();

  public constructor(options: OptimizerOptions | undefined, resources: ResourceScope) {
    this.options = resolveOptimizerOptions(options);
    this.statistics = new StatisticsCatalog(resources, this.options.maxStatisticsBytes);
  }

  public setStatistics(statistics: CollectionStatistics): void {
    this.statistics.set(statistics);
  }

  public close(): void {
    this.statistics.clear();
  }

  public plan(
    query: LogicalQuery,
    context: QueryContext,
    overlay: {
      readonly hasPendingWrites?: boolean;
      readonly hasSchemaChanges?: boolean;
      readonly protectedSelection?: boolean;
    } = {},
  ): PhysicalPlan {
    context.assertActive();

    const started = performance.now();

    try {
      if (this.options.strategy === "rule-based")
        return this.baseline.plan(query, context.catalog, context.limits);

      return this.planner.plan(
        query,
        planningContext(query, {
          catalog: context.catalog,
          generation: context.snapshot.manifest.transactionId,
          statistics: this.statistics.get(query.collection),
          options: this.options,
          limits: context.limits,
          resources: context.resources,
          hasPendingWrites: overlay.hasPendingWrites ?? false,
          hasSchemaChanges: overlay.hasSchemaChanges ?? false,
          protectedSelection: overlay.protectedSelection ?? false,
          signal: context.signal,
        }),
      );
    } finally {
      context.metrics.planningDurationMs += performance.now() - started;
    }
  }
}
