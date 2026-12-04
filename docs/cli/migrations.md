---
id: "cli-migrations"
title: "Migration commands"
description: "Apply reviewed schema versions through the correct connection."
category: "cli"
audience: ["developers", "architects"]
slug: "/docs/cli/migrations"
order: 4
packages: ["@duraxis/cli", "@duraxis/migrations"]
keywords: ["duraxis", "cli"]
related: ["cli-introduction", "cli-initialization"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "cli"
prerequisites: []
nextSteps: []
---

# Migration commands

Use migration:create for manual work, migration:generate for schema differences, migrate:status for history, migrate:check for artifact/snapshot validation, migrate:drift for managed-schema differences and migrate:up to apply. migrate:down requires --allow-destructive; to retains its target version when rolling back. migrate:baseline records a matching initial schema without replaying its up callback. Select named connections with --database. Memory is process-local and does not preserve history between CLI invocations. [The CLI registry](../../packages/cli/src/registry/command-registry.ts) is the exact command/option source.
