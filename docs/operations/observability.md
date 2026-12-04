---
id: "operations-observability"
title: "Observability"
description: "Distinguish planned strategies from actual storage work."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/observability"
order: 12
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-lifecycle"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Observability

EXPLAIN reports indexes, coverage, aggregate/distinct strategy, boundary optimization, sorting and materialization. QueryExecutorOptions.onMetrics records actual context counters after cleanup: entries/nodes, documents, logical reads/bytes, input/output rows, groups, duration and peak accounted memory. Database/driver metrics expose mutations, concurrency and storage work. Local active-context gauges are not a global ownership census. Driver-internal retries/wire bytes need transport-level instrumentation; do not equate logical reads with AWS bills.
