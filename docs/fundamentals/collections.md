---
id: "fundamentals-collections"
title: "Collections"
description: "Define the catalog the engine uses for validation and indexing."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/collections"
order: 3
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

# Collections

`database.defineCollection(definition)` installs a collection with fields, indexes, optional foreign keys and an additional-field policy. Primary columns use string, safe integer number, or Date identities. `$id` is the engine's query reference to an identifier; an ordinary entity primary property maps to it.

Define required and nullable independently. `required` controls omission; `nullable` controls explicit null. Composite secondary indexes omit a document if any component is missing. Required indexed fields therefore help prove complete row coverage.

Use migrations for versioned changes to existing collections. Collection, document and index roots publish together, and commit validates the final schema. See [schemas](schemas.md) and [indexes](indexes.md).
