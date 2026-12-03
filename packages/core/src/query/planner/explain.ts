import type {
  PhysicalAccess,
  PhysicalPlan,
  ExplainResult,
  ExecutionOperatorDescription,
} from "./physical-plan.js";

function inspect(access: PhysicalAccess, indexes: Set<string>, operators: string[]): void {
  operators.push(access.type);
  if ("index" in access) indexes.add(access.index);

  if (access.type == "union" || access.type == "intersection")
    for (const input of access.inputs) inspect(input, indexes, operators);
}

export function explainPhysicalPlan(plan: PhysicalPlan): ExplainResult {
  const indexes = new Set<string>();
  const operators: string[] = [];

  inspect(plan.access, indexes, operators);
  if (plan.aggregation?.indexOnly) operators.push("index-only");

  let operatorTree: ExecutionOperatorDescription = {
    operator: plan.access.type,
    ...(plan.aggregation ? { indexOnly: plan.aggregation.inputIndexOnly } : {}),
    collection: plan.collection,
    alias: plan.alias,
  };

  const wrap = (operator: string) => {
    operatorTree = { operator, input: operatorTree };
  };

  if (plan.drivingPredicate) {
    operators.push("driving-filter");
    wrap("driving-filter");
  }

  for (const join of plan.joins ?? []) {
    indexes.add(`${join.collection}/${join.index}`);
    operators.push(`${join.type}:batched-index-join`);
    operatorTree = {
      operator: `${join.type}:batched-index-join`,
      ...(plan.aggregation ? { indexOnly: join.indexOnly } : {}),
      collection: join.collection,
      alias: join.alias,
      input: operatorTree,
    };
  }

  if (plan.residualPredicate) {
    operators.push("filter");
    wrap("filter");
  }
  if (plan.aggregation) {
    operators.push(`${plan.aggregation.strategy}-aggregate`);

    wrap(`${plan.aggregation.strategy}-aggregate`);

    if (plan.aggregation.having) {
      operators.push("having");
      wrap("having");
    }
  }

  if (plan.joins?.length && plan.resultMode === "roots") {
    operators.push("joined-roots");
    wrap("joined-roots");
  }

  if (plan.joins?.length && plan.resultMode === "root-ids") {
    operators.push("distinct-root-ids");
    wrap("distinct-root-ids");
  }

  if (plan.requiresSort) wrap("sort");
  if (plan.limit != null) wrap("limit");
  if (plan.projection) wrap("projection");

  if (plan.requiresSort) operators.push("sort");
  if (plan.limit != null) operators.push("limit");
  if (plan.projection) operators.push("projection");

  if (plan.aggregation) {
    operators.push("raw-projection");
    wrap("raw-projection");
  }

  return {
    plan,
    operatorTree,
    materialization: [
      ...(plan.joins?.length ? ["bounded join batches and LRU caches"] : []),
      ...(plan.resultMode === "roots" && plan.joins?.length ? ["one complete root graph"] : []),
      ...(plan.aggregation?.strategy === "hash"
        ? ["bounded hash groups and distinct accumulators"]
        : []),
      ...(plan.aggregation?.strategy === "stream"
        ? ["one group and its bounded distinct accumulators"]
        : []),
      ...(plan.requiresSort
        ? [
            plan.aggregation
              ? plan.limit !== undefined
                ? "bounded raw top-K sort"
                : "bounded raw sort (no spill)"
              : "global sort with configured spill policy",
          ]
        : []),
    ],
    selectedIndexes: [...indexes].sort(),
    operators,
    residualFilter: plan.residualPredicate ?? null,
  };
}
