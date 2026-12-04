---
id: "performance-aggregations"
title: "Aggregation performance"
description: "Reduce document reads with proven covering plans."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/aggregations"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "performance"]
related: ["performance-joins", "performance-reads"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "performance"
prerequisites: []
nextSteps: []
---

# Aggregation performance

The recorded 10K Memory grouped COUNT/SUM workload measured application grouping at 509.77 ms p50 and covering native streaming at 407.57 ms p50: about 1.251x throughput-equivalent speedup and 20.05% lower latency. Logical GETs decreased from 10,664 to 486 (95.44%); document GETs decreased from 10,000 to zero. Three repetitions on a shared Linux host are not a production tail-latency study. Disk and SDK-fixture results are separate entries in the machine-readable evidence.

[Evidence or reproducible implementation](../../benchmarks/results/aggregates-2026-12-03.json). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
