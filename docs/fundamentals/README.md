---
id: "fundamentals-readme"
title: "Fundamentals"
description: "Navigate Duraxis fundamentals documentation."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals"
order: 8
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

# Fundamentals

Choose a topic to move from application decisions to the corresponding implementation and operating contract.

- [Shared configuration](configuration.md): Keep CLI, standalone and framework connections aligned.
- [Named connections](connections.md): Separate persistence domains with explicit connection identities.
- [Collections](collections.md): Define the catalog the engine uses for validation and indexing.
- [Documents](documents.md): Store validated records and update them transactionally.
- [Schema lifecycle](schemas.md): Separate empty-database setup from deployed schema evolution.
- [Data types](data-types.md): Represent domain values with explicit scalar and JSON semantics.
- [Index design](indexes.md): Reduce candidate reads and make eligible relational queries index-only.
