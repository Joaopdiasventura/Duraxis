---
id: "performance-writes"
title: "Write performance"
description: "Preserve validation and atomic publication when comparing write paths."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/writes"
order: 4
packages: ["@duraxis/core"]
keywords: ["duraxis", "performance"]
related: ["performance-aggregations", "performance-joins"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "performance"
prerequisites: []
nextSteps: []
---

# Write performance

The write-path review and later legacy-path follow-up record validation/serialization, insertion, updates, indexed updates and batch-20 timings. The aggregate expansion follow-up retained small positive latency differences rather than declaring all writes faster. Compare identical payload sizes, iterations, runtime and instrumentation; the Inspector allocation profiler changes absolute timings.

[Evidence or reproducible implementation](../../benchmarks/results/write-path-review.json). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
