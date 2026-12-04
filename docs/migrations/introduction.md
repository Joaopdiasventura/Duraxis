---
id: "migrations-introduction"
title: "Transactional migrations"
description: "Evolve data, schema and history together one version at a time."
category: "migrations"
audience: ["developers", "architects"]
slug: "/docs/migrations/introduction"
order: 1
packages: ["@duraxis/migrations"]
keywords: ["duraxis", "migrations"]
related: ["migrations-workflow", "migrations-artifacts"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "migrations"
prerequisites: []
nextSteps: []
---

# Transactional migrations

MigrationRunner applies ordered artifacts, validates checksums and expected schema snapshots, runs a callback and records protected history in the same Core transaction. CLI loads filesystem artifacts; the engine has no dependency on ORM/Nest or file discovery. One successful migration remains committed if a later version fails. Read [workflow](workflow.md) before deploying changes and [the detailed runner contract](../reference/migrations-details.md) for rollback and baseline semantics.
