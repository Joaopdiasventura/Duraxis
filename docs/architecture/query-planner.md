<p align="center">
  <img src="../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Query planning

## Experimental cost-based rollout

`optimizer.strategy` explicitly enables `cost-based` ranking or `shadow` comparison.
The default remains `rule-based`. This rollout ranks existing physical operators; segmented
records and physical field reads are not implemented. It is not the completed adaptive
materialization feature.

`QueryPlanningService` owns one resolved configuration and a bounded, process-local statistics
catalog. Database queries, pages, aggregates and explains share it with database-created
transactions. `PlanningContext` captures the query catalog, schema signature, manifest transaction
generation, statistics, storage profile, limits, resource scope and overlay/protection flags.
Planning is synchronous and performs no storage I/O. Snapshot acquisition can still perform the
normal control/manifest reads; transaction explain needs no additional reads.

`RuleBasedPlanner.planCandidate()` reuses the baseline's complete pipeline construction.
Candidates retain full residual predicates, grouping and DISTINCT decisions, boundary eligibility,
ordering and logical projections. `AccessPathEnumerator` requires row completeness before using
a secondary index, including entity ordering and constrained compound prefixes. Statistics
never authorize a sparse index or prove an empty result. The compiler validates each additional
candidate before scoring. Baseline plans win equal-cost ties.

Initial exploration includes collection scans, primary multi/range access, secondary range/multi
access and complete covering aggregate scans. Existing union, boundary, late materialization and
aggregation strategies remain available through the baseline pipeline. Independent intersections,
join alternatives and unrestricted join reordering are not enumerated. Primary/unique lookups
and proven-empty queries retain their direct fast paths.

Mutation selection, `require-index`, protected reads, transaction overlays, joins and cursor
continuations retain explicit Rule-Based fallbacks. No execution error triggers fallback or
restarts a partially consumed iterator. Supplied aggregate plans must still exactly match a freshly
reconstructed baseline or selected CBO plan, after removing optimizer diagnostics. Existing
restrictions on other supplied plans remain in force.

Candidate, work and accounted memory budgets bound additional exploration. Runtime cancellation,
storage integrity checks, admission and query resource limits remain independent safeguards.
Budgets do not replace the baseline's logical validation limits. See the
[qualification report](../engineering-reports/optimizer-rollout-2026-12-08.md) for measured
evidence and outstanding acceptance gates.

## Rule-Based baseline

Select useful access without hiding the resulting work.

## Decision and implementation

PredicateAnalyzer extracts constraints; AccessPathEnumerator considers primary, unique, compound-range and set paths. RuleBasedPlanner prioritizes restrictive indexed access, then complete coverage and compatible ordering. Residual predicates remain unless safely eliminated.

## Correctness, failure and cost

Plan selection is deterministic and does not depend on invented statistics. Coverage cannot omit relevant sparse rows. EXPLAIN exposes selected indexes, aggregate strategy, document requirements, sorting and materialization. Incorrect supplied aggregate plans are rejected against the logical query.

## Implementation evidence

- [Source](../../packages/core/src/query/planner/rule-based-planner.ts)
- [Tests](../../packages/core/src/__test__/query-planner.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)

## From predicate to executable pipeline

The planner first validates the logical query and analyzes equality and range constraints. It considers available indexes, including composite equality prefixes, and keeps residual predicates unless their removal is proven safe. A selective index can be preferable to a less selective covering one. Coverage requires the fields needed by filtering, grouping, projection, ordering and joins, as well as proof that relevant rows are present in the index.

The selected access path is compiled into operators in the same query context. Covered predicates can reject index candidates before document fetch; uncovered work uses bounded retrieval and a residual filter. A compatible index order can support streaming grouping or DISTINCT; otherwise resource-bounded hash state is needed. ORDER BY with LIMIT can use Top-K, while a boundary MIN/MAX optimization is valid only under its additional restrictions. [Physical execution](physical-execution.md) explains relational versus entity results, and [EXPLAIN](../queries/optimization.md) distinguishes a plan from actual measured execution.
