---
id: "performance-memory"
title: "Memory consumption"
description: "Separate operator state, accounted budgets and sampled process memory."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/memory"
order: 8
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

# Memory consumption

At 10K Memory records, recorded covering streaming context peak was 1,934,414 bytes and the separate high-cardinality hash workload used 8,532,890 bytes. Their grouping cardinalities differ; this is not a pure operator-only comparison. Global accumulator state and ordered active-group state do not retain all rows, apart from distinct sets. Context peaks include bounded index caches, overlays and buffers. Sampled RSS/heap can miss short peaks and resource reservations are not a hard V8 cap.

[Evidence or reproducible implementation](../../benchmarks/results/aggregates-2026-12-03.json). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
