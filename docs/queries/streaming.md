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
---

# Streaming results

database.aggregate and transaction.aggregate return AsyncIterable relational rows. ORM streamRaw preserves inference; materializing aggregateAll/getRawMany additionally enforce result budgets. Use for-await and break/return to trigger cleanup. AbortSignal cancels supported execution. A transaction stream must be fully consumed while its context is active; iteration after closure rejects. Global accumulators retain state instead of input rows, and ordered grouping retains the active group. Hash grouping, DISTINCT, joins, sorting and pending writes may require bounded retained state; streaming is not a promise of constant total process memory.
