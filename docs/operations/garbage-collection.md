---
id: "operations-garbage-collection"
title: "Safe reclamation"
description: "Delete only what the supported reachability model proves disposable."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/garbage-collection"
order: 13
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-lifecycle"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Safe reclamation

Local exclusive maintenance can use GarbageCollector and reachability traversal under its documented controls. Shared S3 destructive reclamation remains unsupported until remote snapshot and preparation reachability protection is established. Inventory entries are unverified physical facts. Preserve control/outcome roots during checkpoints and retain data needed by captured snapshots. cleanupOwnership removes logical terminal locks/leases and differs from physical object deletion. See [GC architecture](../architecture/garbage-collection.md).

## Decide whether reclamation is safe

For an exclusively owned local database, establish the maintenance window and retained snapshots before using the supported collector and reachability controls. Run inventory and verification first, preserve the current roots and outcome evidence, and review failures before resuming application traffic. A list of unreferenced-looking objects is not sufficient evidence while snapshots or in-progress preparation can still reference them.

Do not perform destructive shared S3 reclamation with the current implementation. A lifecycle rule that removes objects by age can violate the same reachability requirement; exclude the database namespace unless the retention policy is independently proven safe. Logical `cleanupOwnership` removes eligible terminal lock/lease metadata, not physical database objects.
