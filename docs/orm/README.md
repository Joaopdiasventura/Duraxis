---
id: "orm-readme"
title: "Orm"
description: "Navigate Duraxis orm documentation."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm"
order: 9
packages: ["@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-introduction", "orm-entities"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "orm"
prerequisites: []
nextSteps: []
---

# Orm

Choose a topic to move from application decisions to the corresponding implementation and operating contract.

- [Typed persistence with ORM](introduction.md): Map domain objects to the native transaction and query engine.
- [Entities](entities.md): Give domain classes stable collection identities.
- [Columns](columns.md): Express persistence rules next to domain properties.
- [Repositories](repositories.md): Keep service code typed and transaction-aware.
- [Relationships](relationships.md): Query related domain records through native indexed joins.
- [Generated values](generated-values.md): Let the engine supply identities and lifecycle timestamps.
- [Validation](validation.md): Reject invalid records before they enter a published catalog.
- [Repository mutations](mutations.md): Update selected records with explicit safety and return policies.
