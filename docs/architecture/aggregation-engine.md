---
id: "architecture-aggregation-engine"
title: "Aggregation engine"
description: "Compute native relational results without retaining every input document."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/aggregation-engine"
order: 10
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-package-boundaries"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "architecture"
visibility: "public"
navigationGroup: "architecture"
prerequisites: []
nextSteps: []
---

# Aggregation engine

Compute native relational results without retaining every input document.

## Decision and implementation

Reusable kernels initialize, accumulate, merge and finalize. Compatible states fuse SUM/AVG on the same decoded field. GlobalAggregate maintains accumulators, StreamingGroupAggregate emits one contiguous group at a time, and HashAggregate stores canonical typed keys. DISTINCT has ordered and hash strategies.

## Correctness, failure and cost

Counts ignore null/missing except COUNT(*); empty global aggregation emits one record. Neumaier summation reduces cancellation error and rejects non-finite results. Distinct sets, group keys and states are accounted. Hash cardinality and IEEE-754 arithmetic remain explicit limits.

## Implementation evidence

- [Source](../../packages/core/src/query/executor/operators/relational-operators.ts)
- [Tests](../../packages/core/src/__test__/aggregate.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
