---
id: "operations-resource-budgets"
title: "Resource budgets"
description: "Set admission and working-state ceilings explicitly."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/resource-budgets"
order: 3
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

# Resource budgets

DuraxisDatabaseOptions.resources overrides positive integer defaults. Limits cover document/storage-read bytes, query and transaction memory, writes, results, predicates, snapshots, iterators, locks, pending operations and deadlines. Current defaults live in DEFAULT_RESOURCE_LIMITS; see the generated Core reference rather than duplicating a mutable numeric table. ResourceExhaustedError is an explicit failure. Accounted working memory is not V8 heap/RSS, and a streaming API does not bound transaction write staging.
