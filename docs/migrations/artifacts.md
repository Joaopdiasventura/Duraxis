---
id: "migrations-artifacts"
title: "Artifacts and identity"
description: "Make migration history reproducible across source and emitted JavaScript."
category: "migrations"
audience: ["developers", "architects"]
slug: "/docs/migrations/artifacts"
order: 3
packages: ["@duraxis/migrations", "@duraxis/cli"]
keywords: ["duraxis", "migrations"]
related: ["migrations-introduction", "migrations-workflow"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "migrations"
prerequisites: []
nextSteps: []
---

# Artifacts and identity

CLI artifact identity uses its pinned TypeScript 5.9.3 normalizer, two ES2022 ESM transpile/print passes and removed comments. Formatting and type-only edits are excluded; executable changes alter the checksum. Imported helpers are not transitively hashed, so historical migrations must be self-contained with immutable dependencies. Ship supported ESM artifacts without bundling/minification or downlevel rewrites. Programmatic callers supply a checksum of the immutable executable artifact and an expected snapshot. See [the detailed identity contract](../reference/migrations-details.md).
