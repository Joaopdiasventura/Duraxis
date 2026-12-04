---
id: "queries-streaming"
title: "Streaming results"
description: "Consume native rows incrementally and close iterators deterministically."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/streaming"
order: 9
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "queries"
prerequisites: []
nextSteps: []
---

# Streaming results

database.aggregate and transaction.aggregate return AsyncIterable relational rows. ORM streamRaw preserves inference; materializing aggregateAll/getRawMany additionally enforce result budgets. Use for-await and break/return to trigger cleanup. AbortSignal cancels supported execution. A transaction stream must be fully consumed while its context is active; iteration after closure rejects. Global accumulators retain state instead of input rows, and ordered grouping retains the active group. Hash grouping, DISTINCT, joins, sorting and pending writes may require bounded retained state; streaming is not a promise of constant total process memory.

In the [Workspace analytics fixture](../examples/analytics.ts), consume the raw projection as it arrives:

```ts
for await (const row of comments
  .createQueryBuilder("c")
  .select({ node: "c.nodeId" })
  .where("c.documentId", "eq", "d1")
  .streamRaw()) {
  console.log(row.node);
}
```

The seeded example yields `n1`, `n1`, and `n2`; without explicit ordering, do not depend on that sequence. If the query is made through a transaction-scoped repository, create and consume the iterator inside the transaction callback. Stopping a `for await` loop early closes the iterator; propagate errors rather than treating an incomplete stream as a complete result.
