---
id: "performance-joins"
title: "Join performance"
description: "Evaluate batched access and graph construction together."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/joins"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "performance"]
related: ["performance-aggregations", "performance-reads"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "performance"
prerequisites: []
nextSteps: []
---

# Join performance

The delivery runs compare equivalent hydrated identity graphs using a frozen historical loader algorithm on current Core, sequential indexed lookups and native batches. Memory many-to-many p50 was 26.20 ms loader versus 22.71 ms native in the displayed 16-parent workload; native latency did not improve uniformly across cases. Preserve the selective investigation and high-fanout regressions rather than publishing a global speedup.

[Evidence or reproducible implementation](../engineering-reports/join-benchmarks-2026-12-02.md). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
