---
id: "architecture-transaction-engine"
title: "Transaction engine"
description: "Validate a business change before publishing a new shared state."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/transaction-engine"
order: 14
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-package-boundaries"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Transaction engine

Validate a business change before publishing a new shared state.

## Decision and implementation

Transactions capture a view, record dependencies and stage writes. CommitCoordinator prepares immutable data/index objects and a commit record, then conditionally advances the authoritative head. Compatible contention retries preparation without replaying callbacks.

## Correctness, failure and cost

Published roots agree with documents and final schema. Conflicting dependencies reject; unknown publication responses require outcome evidence. Application external side effects are not rolled back. Write staging and commit preparation have bounded admission.

## Implementation evidence

- [Source](../../packages/core/src/commit/commit-coordinator.ts)
- [Tests](../../packages/core/src/__test__/record-rebase.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
