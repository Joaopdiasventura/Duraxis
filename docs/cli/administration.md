---
id: "cli-administration"
title: "Inspect configuration and storage"
description: "Diagnose the application without accidentally opening live storage."
category: "cli"
audience: ["developers", "architects"]
slug: "/docs/cli/administration"
order: 3
packages: ["@duraxis/cli"]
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

# Inspect configuration and storage

config:show, config:validate, connection:list, storage:list and doctor inspect known configuration and metadata. `--evaluate` runs trusted configuration when requested. `storage:check --live` opens the configured driver, checks catalog metadata and closes in finally; Disk requires exclusive ownership and may perform normal recovery housekeeping. upgrade --check inspects compatibility; --apply permits the package-manager update, not a data-format migration. generate:entity and generate:module support dry-run and exclusive file creation. See [CLI source reference](../reference/cli-api.md).
