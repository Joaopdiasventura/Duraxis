---
id: "product-ecosystem"
title: "One persistence ecosystem"
description: "Connect development, execution and operations through focused packages."
category: "product"
audience: ["developers", "architects"]
slug: "/docs/product/ecosystem"
order: 6
packages: ["@duraxis/core"]
keywords: ["duraxis", "product"]
related: ["product-overview", "product-why-duraxis"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "product"
visibility: "public"
navigationGroup: "product"
prerequisites: []
nextSteps: []
---

# One persistence ecosystem

Core executes transactions, documents, indexes and native queries. ORM maps domain entities, relationships and typed builders onto Core. NestJS resolves named connections and transaction-bound repositories. Migrations evolves data, catalog and history atomically per version. CLI initializes projects, loads trusted configuration, generates artifacts and runs administration commands.

The storage contract supports Memory, Disk and S3 adapters. Driver conformance tests are shared internally through the private storage-testkit package; applications do not install that package.

Install only the layers your application uses. Core depends on the storage contract and does not import ORM, NestJS or CLI. Migrations depends on Core; the CLI owns filesystem loading and migration artifact identity. [Package boundaries](../architecture/package-boundaries.md) and [API references](../reference/README.md) describe the extension surface.
