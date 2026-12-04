---
id: "fundamentals-indexes"
title: "Index design"
description: "Reduce candidate reads and make eligible relational queries index-only."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/indexes"
order: 7
packages: ["@duraxis/core"]
keywords: ["duraxis", "fundamentals"]
related: ["fundamentals-configuration", "fundamentals-connections"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "fundamentals"
prerequisites: []
nextSteps: []
---

# Index design

Primary indexes address record identities. Secondary indexes support unique/non-unique scalar or composite keys, with ASC/DESC directions. Define equality fields first, followed by grouping/range fields. For comment counts, `[documentId ASC, nodeId ASC]` lets equality on documentId leave nodeId groups contiguous.

A covering index must include every required predicate, grouping, projection and aggregate field, including join requirements. Complete row coverage must also hold: missing components are omitted from secondary indexes. Explicit nulls are encoded separately. The planner retains residual predicates unless their removal is proven correct.

Unique indexes validate uniqueness during writes and commit. Index changes publish atomically with documents. Use EXPLAIN and actual document-read metrics to verify the intended access path; [optimization](../queries/optimization.md) covers trade-offs.
