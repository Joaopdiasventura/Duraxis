---
id: "architecture-snapshots"
title: "Snapshot management"
description: "Keep multi-stage reads on one consistent generation."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/snapshots"
order: 15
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

# Snapshot management

Keep multi-stage reads on one consistent generation.

## Decision and implementation

A snapshot carries manifest roots and the observed storage version. QueryContext shares catalog, pending writes and bounded page caches across scans, joins and aggregates. Pessimistic contexts capture a protected snapshot after initial ownership.

## Correctness, failure and cost

Ownership, deadlines and close/cancellation guard access, including cached reads. Optional snapshot advancement validates existing dependencies and rejects active queries/predicates or other incompatible state. Distributed snapshot pinning is not implemented; shared-storage deletion remains restricted.

## Implementation evidence

- [Source](../../packages/core/src/query/context/query-context.ts)
- [Tests](../../packages/core/src/__test__/schema-concurrency.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
