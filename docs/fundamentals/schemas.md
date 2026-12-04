---
id: "fundamentals-schemas"
title: "Schema lifecycle"
description: "Separate empty-database setup from deployed schema evolution."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/schemas"
order: 5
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

# Schema lifecycle

ORM supports `create`, `validate` and `validate-managed`. Creation initializes missing structures; validation checks mappings; managed validation also checks unexpected indexes on managed collections. None applies a migration automatically.

With `migrations` enabled, shared configuration implies validation rather than creation. Run migrations before starting the application. Core `alterCollection` and catalog changes can participate in a transaction, including data transformations, but the migration runner adds version order, checksums, expected snapshots and history.

Validation stages affected records and may consume transaction memory. Budget large changes and coordinate incompatible writers. See [schema evolution architecture](../architecture/schema-evolution.md).
