---
id: "architecture-package-boundaries"
title: "Package boundaries"
description: "Install the capabilities your application uses."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/package-boundaries"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-storage-contract"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "architecture"
visibility: "public"
navigationGroup: "architecture"
prerequisites: []
nextSteps: []
---

# Package boundaries

Install the capabilities your application uses.

## Decision and implementation

Core imports only the storage contract at runtime. ORM depends on Core; Nest integrates ORM/Core with supported framework peers; migrations depends on Core. Drivers implement storage without importing ORM. CLI owns trusted file/config loading and commands.

## Correctness, failure and cost

Keep application imports on public package exports. Internal extension exports do not imply interchangeable physical formats. Package manifests and external consumption tests enforce ESM/CommonJS/declaration boundaries.

## Implementation evidence

- [Source](../../packages/core/package.json)
- [Tests](../../scripts/validate-packages.mjs)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
