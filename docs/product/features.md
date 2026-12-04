---
id: "product-features"
title: "Framework capabilities"
description: "Use an integrated transactional engine, query layer and application tooling."
category: "product"
audience: ["developers", "architects"]
slug: "/docs/product/features"
order: 4
packages: ["@duraxis/core"]
keywords: ["duraxis", "product"]
related: ["product-overview", "product-why-duraxis"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "product"
visibility: "public"
navigationGroup: "product"
prerequisites: []
nextSteps: []
---

# Framework capabilities

Duraxis provides document collections; string, number, boolean, date and JSON columns; primary/secondary, composite and unique indexes; optimistic and pessimistic write transactions; native indexed INNER/LEFT joins; global and grouped aggregates; typed raw aliases; streaming; bounded batch mutations; transactional schema migrations; CLI initialization and diagnostics; and NestJS repository injection.

Aggregate functions are COUNT, COUNT DISTINCT, SUM, AVG, MIN and MAX. GROUP BY, HAVING, DISTINCT, ordering and limits operate on relational records without entity hydration. Coverage proofs enable index-only access; ordered grouping retains the active group and hash grouping uses budgeted state.

The framework includes record ownership, leases/fencing, outcome reconciliation, integrity tools, local recovery and resource governance. These mechanisms have distinct [driver requirements](../storage/choosing-a-driver.md). No distributed query execution, SQL parsing, window functions or materialized views are exposed.

The machine-readable [capability catalog](../../website-context/capabilities.json) supplies implementation and source references for public claims.
