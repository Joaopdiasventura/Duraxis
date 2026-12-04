---
id: "performance-reads"
title: "Read performance"
description: "Measure point, indexed and relational access separately."
category: "performance"
audience: ["developers", "architects"]
slug: "/docs/performance/reads"
order: 3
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

# Read performance

Read measurements appear in aggregate, join and security-hardening suites. An index-only aggregate avoids full document GETs; a projected entity query may still decode whole objects. Report whether the workload includes manifest reads, index-page storage reads, cached node visits, entity hydration and OS cache effects. There is no universal single-record latency guarantee or published isolated read capacity figure covering every driver.

[Evidence or reproducible implementation](../../benchmarks/results/security-hardening-1.0.0.json). See [benchmark methodology](methodology.md), [structured evidence](../../website-context/benchmark-evidence.json) and [archive inventory](benchmark-inventory.json).
