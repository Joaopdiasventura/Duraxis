---
id: "architecture-late-materialization"
title: "Late materialization"
description: "Retrieve documents only after useful covered predicates pass."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/late-materialization"
order: 12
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

# Late materialization

Retrieve documents only after useful covered predicates pass.

## Decision and implementation

The compiler scans index candidates, applies safe covered conjuncts, then uses existing bounded document lookup windows and restores candidate order. Target joins perform the same candidate rejection before fetching remaining fields. Full residual WHERE/ON stays in place.

## Correctness, failure and cost

Only proven covered predicates move earlier; OR/NOT are retained conservatively. Limits remain after residual filtering/joins/aggregation. Pending writes shadow committed entries. Reduced document GETs trade key decoding and bounded bookkeeping for avoided object reads.

## Implementation evidence

- [Source](../../packages/core/src/query/executor/operators/index-only.ts)
- [Tests](../../packages/core/src/__test__/aggregate.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
