---
id: "architecture-garbage-collection"
title: "Garbage collection"
description: "Reclaim only objects proven outside required reachable state."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/garbage-collection"
order: 22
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

# Garbage collection

Reclaim only objects proven outside required reachable state.

## Decision and implementation

ManifestReachabilityScanner follows catalog/index/document/history/control roots. Local exclusive maintenance uses the driver ownership model; cleanupOwnership removes safe terminal logical entries through CAS without deleting immutable S3 objects.

## Correctness, failure and cost

Destructive shared-storage GC is unsupported because remote snapshot/preparation protection is incomplete. S3 inventory is unverified physical information and dry-run-only. Checkpointing and GC preserve outcome/control roots, and uncertain reachability must not become deletion permission.

## Implementation evidence

- [Source](../../packages/core/src/gc/garbage-collector.ts)
- [Tests](../../packages/core/src/__test__/maintenance-production.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
