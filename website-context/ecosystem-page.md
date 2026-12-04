---
id: "website-ecosystem-page"
title: "Framework ecosystem"
description: "Connect your application lifecycle without assembling separate persistence engines."
category: "website"
audience: ["developers", "architects", "content-maintainers"]
slug: "/ecosystem"
order: 12
packages: []
keywords: ["duraxis", "product-content"]
related: []
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "product"
visibility: "public"
navigationGroup: "website"
prerequisites: []
nextSteps: []
---

# Framework ecosystem

# From first collection to managed deployment

Core provides transactions, indexes and native queries. ORM brings domain entities and typed repositories. NestJS binds those repositories to application services and active transactions.

CLI initializes a shared configuration and supports diagnostics and artifact generation. Migrations validates ordered versions and publishes schema, transformed records and history together. Memory, Disk and S3 drivers provide physical storage under the same contract.

Use the smallest set that serves your application. Core has no ORM/Nest dependency; migrations does not load filesystem artifacts itself; the CLI handles project tooling. Each package versions independently and declares its dependency/peer compatibility.

[Explore packages](../docs/product/ecosystem.md), [inspect public APIs](../docs/reference/README.md), or [initialize a project](../docs/cli/initialization.md). Asset: package-ecosystem. CTA: **Choose your adoption path**.
