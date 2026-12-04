---
id: "performance-concurrency"
title: "Concurrent transaction performance"
description: "Measure contention and independent work under the same ownership protocol."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/concurrency"
order: 6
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

# Concurrent transaction performance

Concurrency baseline and security-hardening scripts exercise optimistic/pessimistic work, independent writers, conflicts and locks. Include conflict/retry counts and transaction semantics when interpreting throughput. Semantics tests with a loopback SDK transport are evidence of coordination behavior, not AWS throughput. Run an explicitly authorized live experiment before making claims about network latency or provider request cost.

[Evidence or reproducible implementation](../../scripts/stress/concurrency-baseline.mjs). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
