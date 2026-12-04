---
id: "operations-maintenance"
title: "Maintenance"
description: "Use ownership and traversal controls for administrative work."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/maintenance"
order: 11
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

# Maintenance

Schedule integrity/history checks, checkpointing and local garbage collection around the chosen ownership model. verifyHistoryPage bounds each verification page; its continuation is not an authenticated completeness proof. Concurrent maintenance can invalidate references, so use a stable administrative window for whole-history verification. Logical cleanupOwnership pages remove safe terminal metadata through CAS; they are not permission to delete physical shared-storage objects. Keep resource, storage and conflict metrics during operations.
