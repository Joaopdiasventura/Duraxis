---
id: "performance-storage-efficiency"
title: "Storage operation efficiency"
description: "Use measured object work instead of inferred cloud cost."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/storage-efficiency"
order: 9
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

# Storage operation efficiency

The 1K grouped aggregate workloads reduced logical GETs from 1,067 to 60 (94.38%) on Memory, Disk and the in-process S3 SDK fixture. Every document GET was eliminated for the covered data. Driver-internal requests, retries, physical envelopes and network bytes differ from logical reads and payload bytes. No AWS billing reduction follows directly from those counts.

[Evidence or reproducible implementation](../../benchmarks/results/aggregates-2026-12-03.json). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
