---
id: "performance-readme"
title: "Performance"
description: "Navigate Duraxis performance documentation."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance"
order: 11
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

# Performance

Choose a topic to move from application decisions to the corresponding implementation and operating contract.

- [Aggregation performance](aggregations.md): Reduce document reads with proven covering plans.
- [Join performance](joins.md): Evaluate batched access and graph construction together.
- [Read performance](reads.md): Measure point, indexed and relational access separately.
- [Write performance](writes.md): Preserve validation and atomic publication when comparing write paths.
- [Index performance](indexes.md): Understand the trade between indexed reads and maintained keys.
- [Concurrent transaction performance](concurrency.md): Measure contention and independent work under the same ownership protocol.
- [Batch mutation performance](batch-mutations.md): Compare equivalent commit and return semantics.
- [Memory consumption](memory.md): Separate operator state, accounted budgets and sampled process memory.
- [Storage operation efficiency](storage-efficiency.md): Use measured object work instead of inferred cloud cost.
- [Benchmark methodology](methodology.md): Publish comparable evidence with explicit measurement boundaries.
