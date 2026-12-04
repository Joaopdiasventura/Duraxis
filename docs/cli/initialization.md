---
id: "cli-initialization"
title: "Initialize an application"
description: "Generate a coherent configuration instead of assembling disconnected packages."
category: "cli"
audience: ["developers", "architects"]
slug: "/docs/cli/initialization"
order: 2
packages: ["@duraxis/cli"]
keywords: ["duraxis", "cli"]
related: ["cli-introduction", "cli-administration"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Initialize an application

Use `duraxis init --framework standalone --driver memory --no-orm --no-migrations --no-install --dry-run --json` for an offline plan. For a persistent ORM service choose disk, orm and migrations; run migrations before startup. `--yes` accepts defaults but never authorizes unsafe overwrites. Names, source roots, driver flags and package-manager detection are validated. The CLI does not provision buckets or implement custom storage. Full options, environment names, filesystem guards and recovery from installer failure are preserved in [CLI setup](../cli-setup.md).
