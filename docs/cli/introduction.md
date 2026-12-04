---
id: "cli-introduction"
title: "Duraxis CLI"
description: "Initialize, inspect and administer persistence through the official scoped package."
category: "cli"
audience: ["developers", "architects"]
slug: "/docs/cli/introduction"
order: 1
packages: ["@duraxis/cli"]
keywords: ["duraxis", "cli"]
related: ["cli-initialization", "cli-administration"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "cli"
prerequisites: []
nextSteps: []
---

# Duraxis CLI

Run `npx --package @duraxis/cli@latest duraxis init`. The CLI detects an application root, generates one source-root shared configuration, optionally integrates an existing Nest AppModule and plans dependency changes. Run `duraxis help` or `duraxis help init` for metadata-generated usage. Trusted configuration evaluation and live storage access are explicit. [Initialization](initialization.md) and [administration](administration.md) separate offline planning from operational commands.
