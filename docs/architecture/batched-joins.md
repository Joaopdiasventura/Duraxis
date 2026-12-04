---
id: "architecture-batched-joins"
title: "Batched index joins"
description: "Reduce repeated lookups without changing relational cardinality."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/batched-joins"
order: 9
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

# Batched index joins

Reduce repeated lookups without changing relational cardinality.

## Decision and implementation

BatchedIndexJoin groups source keys, uses indexed target lookup windows and retains bounded match/cache state. Qualified bindings support chained joins. LEFT joins create unmatched null bindings after ON filtering. Entity JoinedRoots hydrates complete graphs after relational filtering.

## Correctness, failure and cost

All stages share the QueryContext snapshot and overlay. Multiple to-many matches multiply relational rows; entity root counts deduplicate separately. Large match groups fail memory admission rather than spill. Safe covered target predicates can reject candidates before fetch.

## Implementation evidence

- [Source](../../packages/core/src/query/executor/operators/batched-index-join.ts)
- [Tests](../../packages/core/src/__test__/batched-index-join.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
