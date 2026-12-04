---
id: "product-why-duraxis"
title: "Why Duraxis"
description: "Keep database execution close to application code while choosing how data is stored."
category: "product"
audience: ["developers", "architects"]
slug: "/docs/product/why-duraxis"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "product"]
related: ["product-overview", "product-design-philosophy"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "product"
visibility: "public"
navigationGroup: "product"
prerequisites: []
nextSteps: []
---

# Why Duraxis

Duraxis combines storage control with a consistent application model. Use typed entities and repositories for domain code, then reach the native engine when a query or operational tool needs explicit control.

- **One execution model:** documents, indexes, relational joins and aggregates share snapshots and transaction-local writes.
- **Choose physical storage:** replace the storage adapter while retaining Core and ORM APIs. Match driver ownership and durability to the deployment.
- **Reduce document retrieval:** covering indexes provide values for eligible queries directly from encoded index entries.
- **Manage the lifecycle:** centralized configuration, CLI scaffolding and transactional migrations connect development to deployment.
- **Inspect execution:** EXPLAIN, query metrics and resource budgets make storage work and retained state visible.

Evaluate Duraxis for embedded services, document-oriented applications and controlled shared-object-storage deployments. A dedicated database service may remain preferable when your application requires capabilities outside the [feature catalog](features.md). Choose against requirements, not an unsupported performance comparison.
