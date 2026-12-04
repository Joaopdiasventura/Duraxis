---
id: "architecture-conditional-publication"
title: "Conditional publication"
description: "Make atomic visibility independent of a dedicated database server."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/conditional-publication"
order: 17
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

# Conditional publication

Make atomic visibility independent of a dedicated database server.

## Decision and implementation

Writers prepare immutable objects and update the existing manifest/control key using an observed version. Known CAS rejection reloads state and validates dependencies; a lost response is reconciled instead of interpreted as failure.

## Correctness, failure and cost

Storage conditions must be real atomic comparisons, not read-then-write emulation. Data and index roots become visible together. This provides the publication primitive for migrations and leases; it does not transactionally include remote HTTP side effects.

## Implementation evidence

- [Source](../../packages/core/src/commit/publish-control-head.ts)
- [Tests](../../packages/core/src/__test__/core-preparation.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
