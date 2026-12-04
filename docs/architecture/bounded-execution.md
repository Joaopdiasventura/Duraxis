---
id: "architecture-bounded-execution"
title: "Streaming and bounded execution"
description: "Make retained-state costs explicit."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/bounded-execution"
order: 13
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

# Streaming and bounded execution

Make retained-state costs explicit.

## Decision and implementation

ResourceScope reservations account for caches, pending overlays, decoded values, groups, distinct sets, heaps and materialized outputs. Top-K maintains at most K sorted candidates after aggregation, while full relational sort uses budgeted memory.

## Correctness, failure and cost

ResourceExhaustedError ends execution explicitly. Streams can emit earlier groups before a later error and must be treated as failed when iteration throws. Streaming does not bound transaction write staging or total process RSS. Cancellation and iterator return release reservations.

## Implementation evidence

- [Source](../../packages/core/src/resources/resource-manager.ts)
- [Tests](../../packages/core/src/__test__/resource-governance.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
