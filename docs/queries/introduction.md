---
id: "queries-introduction"
title: "Native queries"
description: "Filter, join and aggregate on one consistent execution context."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/introduction"
order: 1
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-query-builder", "queries-filtering"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Native queries

Core accepts serializable LogicalQuery/AggregateQuery definitions. ORM composes the same operations through immutable typed builders. Entity queries yield QueryRows or hydrated entities; relational queries yield selected alias records. Access, joins and residual WHERE precede aggregation, HAVING, projection, DISTINCT, ordering and limit. Choose the result model deliberately: entity root counting and relational row counting have different semantics.
