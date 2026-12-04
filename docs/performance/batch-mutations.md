---
id: "performance-batch-mutations"
title: "Batch mutation performance"
description: "Compare equivalent commit and return semantics."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/batch-mutations"
order: 7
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

# Batch mutation performance

The mutations suite compares native and per-record operations, including selector and transaction costs. A chunked mutation has independent commits and is not equivalent to one atomic transaction. Keep batch size, affected count, payload, indexes, driver and returning policy in the workload metadata. Missing values in old records mean unmeasured, never zero.

[Evidence or reproducible implementation](../../benchmarks/mutations.mjs). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
