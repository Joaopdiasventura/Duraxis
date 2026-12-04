---
id: "migrations-workflow"
title: "Migration workflow"
description: "Review schema changes before application startup."
category: "migrations"
audience: ["developers", "architects"]
slug: "/docs/migrations/workflow"
order: 2
packages: ["@duraxis/migrations", "@duraxis/cli"]
keywords: ["duraxis", "migrations"]
related: ["migrations-introduction", "migrations-artifacts"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Migration workflow

Initialize with migrations enabled, define entities, run migration:generate, inspect generated artifacts, then migrate:check and migrate:up against the intended connection. Keep executable historical artifacts and snapshots immutable. Deploy with runtime schema validation. Incompatible changes require coordinated writer shutdown or staged application/schema releases; migrations do not supply online DDL coordination. Never run a second Disk owner alongside the application. The [CLI command guide](../cli/migrations.md) describes baseline and explicit destructive rollback.
