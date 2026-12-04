---
id: "performance-indexes"
title: "Index performance"
description: "Understand the trade between indexed reads and maintained keys."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/indexes"
order: 5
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

# Index performance

B+Tree and security-hardening workloads measure index operations, while joins and aggregation report actual index-page reads or context node visits. These are different counters and should not be pooled. Composite covering keys can eliminate document retrieval but add index width and write work. MIN/MAX boundary examples used four total logical GETs in the recorded aggregate workloads; this is dataset-specific evidence, not constant service cost.

[Evidence or reproducible implementation](../../benchmarks/aggregates.mjs). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
