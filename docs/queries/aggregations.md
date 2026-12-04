---
id: "queries-aggregations"
title: "Native aggregation"
description: "Compute grouped results without loading hydrated entities."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/aggregations"
order: 8
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "queries"
prerequisites: ["queries-introduction", "queries-filtering"]
nextSteps: ["queries-streaming", "queries-optimization"]
---

# Native aggregation

Use count, countDistinct, sum, avg, min and max with named output aliases. groupBy/addGroupBy establish keys, HAVING filters output aliases, distinct deduplicates projected records, and ordering/limit apply afterward. `getRawOne`, `getRawMany` and `streamRaw` execute in Core.

COUNT(*) counts every qualifying relational row. COUNT(field) and COUNT DISTINCT ignore null/missing arguments; SUM/AVG/MIN/MAX do too. Empty global input returns one record (count zero, other aggregates null); empty grouped input returns none. Missing grouping keys share the null group. COUNT is number, SUM/AVG are number | null; MIN/MAX preserve supported scalar type with nullability.

SUM/AVG use compensated IEEE-754 arithmetic and reject overflow/non-finite results. Counts reject unsafe integer overflow. Define covering indexes to enable index-only plans; multiple accumulators share a traversal and field decoding. [Executable examples](../examples/standalone.ts), [engine architecture](../architecture/aggregation-engine.md) and [measured evidence](../performance/aggregations.md) provide the complete path.
