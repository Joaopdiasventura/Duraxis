---
id: "architecture-storage-contract"
title: "Storage contract"
description: "Give the engine a reliable conditional object primitive."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/storage-contract"
order: 3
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

# Storage contract

Give the engine a reliable conditional object primitive.

## Decision and implementation

StorageDriver returns isolated byte arrays with opaque versions. Conditional put/delete results distinguish known conflict from unknown mutation outcome. Core requires verified bounded reads; optional iteration, ownership and metrics extend the interface.

## Correctness, failure and cost

A version must identify the actual current object across replacement and recreation. Every cooperating writer obeys the conditions. False capability claims or external unconditional writes invalidate the model. Listing order and cancellation are tested by conformance suites.

## Implementation evidence

- [Source](../../packages/storage/src/contracts/storage-driver.interface.ts)
- [Tests](../../packages/storage-testkit/src/storage-conformance.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
