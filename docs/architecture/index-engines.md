---
id: "architecture-index-engines"
title: "Primary and secondary indexes"
description: "Find identities and indexed values from committed roots."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/index-engines"
order: 6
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

# Primary and secondary indexes

Find identities and indexed values from committed roots.

## Decision and implementation

PrimaryIndex maps logical record keys to immutable document references. SecondaryIndexManager encodes typed scalar/composite keys, direction and primary suffixes for nonunique entries. Documents and index roots publish atomically; sparse missing components are omitted.

## Correctness, failure and cost

Unique validation and index consistency checks guard agreement with documents. Null differs from missing. Index-only decoding reuses persisted keys rather than storing redundant field copies. Pending writes shadow committed identities before merge.

## Implementation evidence

- [Source](../../packages/core/src/indexes/secondary/secondary-index-manager.ts)
- [Tests](../../packages/core/src/__test__/indexed-engine.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
