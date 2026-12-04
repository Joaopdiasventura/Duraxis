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
