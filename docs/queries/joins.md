---
id: "queries-joins"
title: "Native joins"
description: "Read relationships and relational combinations inside one snapshot."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/joins"
order: 7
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

# Native joins

INNER and LEFT equality joins require an indexed target key prefix. Core batches lookups and preserves root input order; ORM relation metadata compiles to these operators. INNER filters may push safe target predicates; LEFT ON predicates determine matches before null bindings. Multiple to-many joins multiply relational input rows. Entity getMany hydrates complete roots; raw aggregation consumes multiplied rows before hydration. Target caches and batches are bounded, while oversized match groups fail resource admission. Joined pessimistic selection locks are rejected. The [detailed join contract](join-specification.md) covers explicit keys, nested aliases and root pagination.
