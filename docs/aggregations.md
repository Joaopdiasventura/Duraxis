# Native aggregation

Aggregations execute in Core, over the same snapshot, transaction overlay and resource scope as ordinary queries. ORM raw queries compile declarative expressions into that pipeline; they do not hydrate entities or aggregate in application JavaScript.

```typescript
import { count, sum } from "@duraxis/orm";

const rows = await repository
  .createQueryBuilder("comment")
  .where("comment.diagramId", "eq", diagramId)
  .select("comment.nodeId", "nodeId")
  .addSelect(count(), "count")
  .addSelect(sum("comment.score"), "score")
  .groupBy("comment.nodeId")
  .having("count", "gt", 1)
  .orderBy("score", "DESC")
  .limit(20)
  .getRawMany();
```

Fields, qualified aliases, numeric aggregate operands, HAVING operands and ordering aliases are checked by TypeScript. Builders are immutable. `select` replaces selections; `addSelect` appends. `groupBy` replaces grouping; `addGroupBy` appends. `having`, `andHaving` and `orHaving` combine result-alias predicates. `getRawOne` returns the first row or null; `streamRaw` returns an async iterable. Breaking iteration closes its snapshot and resources. Raw results are ordinary records without artificial primary keys. Plain raw field projections are supported, including whole JSON columns.

Core callers use `database.queryRaw(query)` / `queryRawAll(query)`, or `transaction.queryRaw(query)` inside a transaction:

```typescript
import { count, sum } from "@duraxis/core";

const query = {
  collection: "comments",
  aggregation: {
    select: [
      { alias: "nodeId", expression: { type: "field", field: "nodeId" } },
      { alias: "count", expression: count() },
      { alias: "score", expression: sum("score") },
    ],
    groupBy: ["nodeId"],
  },
} as const;
for await (const row of database.queryRaw(query)) console.log(row);
```

## Execution and planning

```mermaid
flowchart LR
  Access[Bounded indexed access or permitted scan] --> Join[Batched index join stages]
  Join --> Where[WHERE residual predicates]
  Where --> Aggregate[Scalar, hash, stream or raw projection]
  Aggregate --> Having[HAVING result aliases]
  Having --> Sort[ORDER BY result aliases]
  Sort --> Limit[LIMIT]
  Limit --> Raw[Raw projection]
```

Root predicates may be pushed to access; WHERE is still evaluated before aggregation. Limits and result-alias ordering never truncate joined input. Joins preserve every relational row, including duplicate matches and null-extended LEFT rows. Entity `getCount()` uses native scalar aggregation and counts distinct root identifiers for joined queries; ordinary raw `count()` counts multiplied rows. Entity graph deduplication does not run before raw aggregation.

`ScalarAggregate` holds one accumulator group. `HashAggregate` holds bounded groups. `StreamAggregate` releases each completed group before proceeding when physical index ordering proves grouping adjacency, including equality-constrained index prefixes and ASC/DESC components. Selected nonaggregate fields must be grouping fields when aggregating. Hash groups have no guaranteed output order without ORDER BY.

The rule-based planner prefers bounded access, then evaluates coverage and grouping order. A bounded document-producing path can win over an unbounded covering scan. Covered primary and secondary paths read B+ tree entries without persisted document reads. Join targets can also use covering indexes. Coverage includes WHERE, ON, grouping, aggregate operands and downstream join keys. Index entries are decoded with their schema types, null tags, directions and canonical identifier suffix; malformed encodings fail. Indexed strings containing unpaired UTF-16 surrogates are rejected rather than encoded lossily.

Secondary indexes omit missing indexed values. A full or prefix scan is eligible only when every index component is required/primary or its presence follows from predicates. Otherwise the planner uses a safe permitted access path, or rejects the query under an index-required policy. JSON selection and COUNT(JSON) require documents. Index coverage never bypasses access policy. Index definitions changed inside a transaction cannot be assumed to describe captured persisted index roots: permitted document fallback or explicit rejection preserves correctness.

`explain()` reports access paths, join index coverage, aggregation strategy, driving index-only execution versus whole-pipeline coverage, residual predicates, HAVING, sorting and materialization. Stream aggregation is selected only with proven order; manually supplied incompatible physical plans are rejected.

## Value semantics and limits

| Expression                 | Result              | Null/missing and empty input                                      |
| -------------------------- | ------------------- | ----------------------------------------------------------------- |
| `count()`                  | number              | Counts every input row; empty input is 0                          |
| `count(field)`             | number              | Counts non-null, present values, including JSON; empty input is 0 |
| `countDistinct(field)`     | number              | Counts distinct non-null scalar values; empty input is 0          |
| `sum(field)`               | number or null      | Finite numbers only; empty qualifying input is null               |
| `avg(field)`               | number or null      | Finite numbers only; empty qualifying input is null               |
| `min(field)`, `max(field)` | scalar type or null | Ignore null/missing; empty qualifying input is null               |

Ungrouped aggregation returns one row on empty input. Grouped aggregation returns no rows. Null and missing grouping values share one null group. Dates compare by timestamp; strings follow index ordering. String grouping, distinct and comparison keys require well-formed UTF-8; lossy surrogate encodings fail explicitly. JSON cannot be grouped, ordered, used in distinct accumulators or passed to numeric/extremum aggregates. SUM/AVG use compensated floating-point addition; results retain JavaScript number precision. Nonfinite sums and counts exceeding the safe integer range fail explicitly. AVG can therefore reject an overflowing intermediate sum even when a mathematical average would be finite.

Groups, distinct keys, cached index pages, join state and raw sorting consume the existing query/database working-memory budgets. `maxAggregateGroups` defaults to 100,000 live groups; `maxDistinctValues` defaults to 1,000,000 live distinct entries across accumulators. Stream aggregation bounds live groups but a single group's distinct accumulator remains subject to limits. Distinct root counting exploits contiguous root rows without a whole-query identifier set. Cancellation, duration and examined-entry limits apply throughout.

Raw ORDER BY uses a bounded in-memory sort or bounded top-K when LIMIT is present. It does not spill; exceeding `maxSortRowsInMemory` or working memory fails explicitly. Hash aggregation and distinct accumulation also fail at their limits instead of spilling. `getRawMany` additionally obeys materialized-result limits; streaming avoids that final materialization. A high-fanout join can still exhaust join limits for batches containing multiple distinct keys; singleton covered secondary lookups stream matches.

Raw queries reject entity hydration, pessimistic locks, cursor pagination and mutation terminals. Transactions preserve their existing isolation guarantees, read-your-own-writes and pending insert/update/delete visibility. They do not gain stronger predicate locking. All participating collections use one captured snapshot. See [native joins](batched-index-joins.md) and [resource policies](production-hardening.md).

## Validation and measurements

The independent reference aggregator materializes bounded input and computes groups separately from native accumulators. Differential tests compare scalar/hash/stream results, including randomized inputs and transaction overlays. Memory, disk reopening and simulated S3 tests verify persisted-document-free covered execution. Live S3 validation remains an explicit opt-in.

See [benchmarks](../benchmarks/README.md) for reproducible matrices and [measured results](aggregation-benchmarks-2026-12-02.md) for the measurements and verification limits of this implementation.
