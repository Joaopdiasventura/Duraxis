---
id: "architecture-schema-evolution"
title: "Schema evolution"
description: "Publish transformed data, catalog and migration evidence together."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/schema-evolution"
order: 23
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

# Schema evolution

Publish transformed data, catalog and migration evidence together.

## Decision and implementation

Core stages catalog replacement and validates final records, unique indexes and foreign keys. MigrationRunner checks expected predecessor/snapshot and writes protected history in the same transaction. Changed indexes can use scan/sort paths before commit.

## Correctness, failure and cost

No callback replay or implicit partial commit occurs. Required backfills/type conversions need explicit transformations. Schema-only transactions can rebase only when dependencies allow it. Affected records and transformed writes consume transaction memory; coordinate incompatible application writers.

## Implementation evidence

- [Source](../../packages/migrations/src/runner.ts)
- [Tests](../../packages/core/src/__test__/schema-evolution.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
