---
id: "queries-optimization"
title: "Query optimization"
description: "Use evidence to reduce document access and retained state."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/optimization"
order: 11
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "queries"
prerequisites: []
nextSteps: []
---

# Query optimization

Start with restrictive predicates and an index whose equality prefix matches them. Add required grouping/projection fields when a covering key is appropriate; the planner does not blindly prefer coverage over restriction. Sparse indexes must prove relevant row coverage. Input order enables streaming grouping/deduplication. A single eligible MIN/MAX terminates at the first qualifying non-null boundary; mixed aggregates share a full traversal. Late materialization evaluates covered predicates before fetching surviving documents. EXPLAIN describes eligibility and strategy; actual metrics report entries, nodes, document reads, logical storage bytes, groups and accounted memory. Ambiguous legacy UTF-8 keys and transaction-local schema changes can require document validation. See [storage efficiency](../performance/storage-efficiency.md).
