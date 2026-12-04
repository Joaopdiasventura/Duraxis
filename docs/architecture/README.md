---
id: "architecture-readme"
title: "Architecture"
description: "Navigate Duraxis architecture documentation."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture"
order: 26
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-package-boundaries"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "architecture"
visibility: "public"
navigationGroup: "architecture"
prerequisites: []
nextSteps: []
---

# Architecture

Choose a topic to move from application decisions to the corresponding implementation and operating contract.

- [Architecture overview](overview.md): Keep application APIs, engine decisions and physical storage in separate layers.
- [Package boundaries](package-boundaries.md): Install the capabilities your application uses.
- [Storage contract](storage-contract.md): Give the engine a reliable conditional object primitive.
- [Physical storage formats](physical-formats.md): Validate bytes and ownership rather than relying on object names alone.
- [Copy-on-write B+Tree](bplus-tree.md): Retain readable snapshots while indexes change.
- [Primary and secondary indexes](index-engines.md): Find identities and indexed values from committed roots.
- [Rule-based query planner](query-planner.md): Select useful access without hiding the resulting work.
- [Physical execution](physical-execution.md): Compose access, relational work and result semantics on one context.
- [Batched index joins](batched-joins.md): Reduce repeated lookups without changing relational cardinality.
- [Aggregation engine](aggregation-engine.md): Compute native relational results without retaining every input document.
- [Index coverage](index-coverage.md): Prove when encoded entries can replace document retrieval.
- [Late materialization](late-materialization.md): Retrieve documents only after useful covered predicates pass.
- [Streaming and bounded execution](bounded-execution.md): Make retained-state costs explicit.
- [Transaction engine](transaction-engine.md): Validate a business change before publishing a new shared state.
- [Snapshot management](snapshots.md): Keep multi-stage reads on one consistent generation.
- [Control Head](control-head.md): Coordinate data publication and record ownership with one authoritative CAS.
- [Conditional publication](conditional-publication.md): Make atomic visibility independent of a dedicated database server.
- [Record-level conflict detection](conflict-detection.md): Allow compatible independent commits without guessing about observations.
- [Distributed record locks](distributed-locks.md): Protect dynamically discovered identities across cooperating writers.
- [Leases and fencing](leases-fencing.md): Make delayed or revoked owners unable to publish under the protocol.
- [Recovery and outcomes](recovery.md): Distinguish storage recovery from application-level replay.
- [Garbage collection](garbage-collection.md): Reclaim only objects proven outside required reachable state.
- [Schema evolution](schema-evolution.md): Publish transformed data, catalog and migration evidence together.
- [Resource management](resource-management.md): Bound engine work and make failure cleanup deterministic.
- [Security architecture](security-architecture.md): Protect storage integrity and query boundaries without confusing them with authorization.
