<p align="center">
  <img src="../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Query optimization

## Experimental cost-based configuration

Opt in through the existing database options. The same options pass through
`defineDuraxisConfig({ driver, database: { optimizer: ... } })`, ORM creation, NestJS connections
and CLI configuration resolution; there is no separate ORM or transaction optimizer setting.

```typescript
const database = new DuraxisDatabase({
  storage,
  optimizer: {
    strategy: "cost-based", // "rule-based" (default), "cost-based", or "shadow"
    objective: "balanced",
    storageProfile: "s3", // relative coefficients; not measured service latency or AWS prices
    maxCandidates: 32,
    maxPlanningWork: 16384,
    maxPlanningBytes: 1024 * 1024,
    maxStatisticsBytes: 1024 * 1024,
  },
});

await database.analyze("items", {
  maxRecords: 10000,
  maxBytes: 16 * 1024 * 1024,
  maxDistinctValues: 64,
  signal,
});

const explanation = await database.explain(query);
console.log(explanation.optimizer, explanation.planningDurationMs);
```

`analyze()` explicitly scans one captured snapshot, with bounded records, input bytes, distinct
values and query memory. It can read one additional record to detect a record-budget overflow;
byte limits are checked after each bounded driver response. Overflow or cancellation fails and
does not install partial statistics. It does not run during normal planning. Returned administrative
statistics can contain scalar values; avoid logging them when they are sensitive. Optimizer
diagnostics contain costs and index names, without copying those values.

Statistics include exact bounded collection counts/serialized sizes, field sizes and null/missing
fractions, capped value frequencies, and index entry/prefix cardinalities. Long scalar values are
excluded from frequency tracking. They remain size observations. There are no histograms,
persisted statistics, background scans or automatic refreshes. A different schema signature or
manifest transaction generation causes fallback, even if only another collection changed.
Statistics disappear when the database closes. `setQueryStatistics()` can explicitly install
compatible externally collected estimates; malformed values are rejected on admission.

Profiles `memory`, `disk` and `s3`, or a custom `StorageCostProfile`, translate requests, byte
transfer and CPU work into relative units. They account for page traversal/cache reuse estimates,
document lookups, bounded request concurrency, grouping, DISTINCT and sorting. These are
uncalibrated estimates, not latency predictions. Correlated conjunctions use the smallest marginal
selectivity instead of multiplying independent probabilities. Unknown ranges remain uncertain.
Estimated zero cardinality never becomes a correctness proof or an empty access operator.

Objectives are `balanced`, `latency`, `throughput`, `memory` and `monetary-cost`. Monetary scoring
requires explicitly configured `requestPriceUsd`, `transferPricePerGbUsd` and a positive
`monetaryUnitUsd`. Prices are deployment inputs, not default provider prices. No measured cloud
savings are claimed. Runtime admission and integrity checks apply regardless of estimated cost.

`shadow` evaluates alternatives and reports `shadowCandidate` while executing the Rule-Based
plan. Explain includes candidate estimates, selected materialization, savings relative to the
baseline estimate, confidence and fallback reasons. Planning duration is separate from the
deterministic physical plan. See [planner architecture](../architecture/query-planner.md) for
current eligibility restrictions.

## Logical and physical projection

`.select()` and Core `projection` define returned properties. This rollout can use existing
index-only relational access or complete V1 document reads. Entity projections still fetch and
verify complete records; the optimizer never reports their smaller returned objects as physical
field-read savings. Projection does not change hydration or partial-entity save semantics.

Physical field retrieval, segmented records, range coalescing, directory caches and strict
physical projection are not supported in this rollout. Supplying a `materialization` policy fails
explicitly, including through JavaScript configuration; no strict policy silently reads full payloads. A future
adaptive materializer must compare complete and selective requests: extra remote directory/range
requests can cost more than transferring one complete small or cached document.

## Existing execution optimizations

Start with restrictive predicates and an index whose equality prefix matches them. Add required grouping/projection fields when a covering key is appropriate; the planner does not blindly prefer coverage over restriction. Sparse indexes must prove relevant row coverage. Input order enables streaming grouping/deduplication. A single eligible MIN/MAX terminates at the first qualifying non-null boundary; mixed aggregates share a full traversal. Late materialization evaluates covered predicates before fetching surviving documents. EXPLAIN describes eligibility and strategy; actual metrics report entries, nodes, document reads, logical storage bytes, groups and accounted memory. Ambiguous legacy UTF-8 keys and transaction-local schema changes can require document validation. See [storage efficiency](../performance/storage-efficiency.md).
