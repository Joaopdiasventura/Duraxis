---
id: "fundamentals-configuration"
title: "Shared configuration"
description: "Keep CLI, standalone and framework connections aligned."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/configuration"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "fundamentals"]
related: ["fundamentals-connections", "fundamentals-collections"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "fundamentals"
prerequisites: []
nextSteps: []
---

# Shared configuration

`defineDuraxisConfig` from Core accepts a connection or a named `connections` map. A connection supplies `driver`, optional `location`/`baseDirectory`, `database` options, entities/discovery, schema mode and migrations. `createDatabase` initializes Core; `createORM` initializes mappings on the same model. Nest `forRoot` accepts the shared configuration.

Prefer a driver factory: it receives a `DuraxisDriverContext` with root, directory, environment overrides and `resolvePath`. Factory-created drivers are owned by the resulting runtime by default. Supplied instances stay externally owned unless `closeStorage` is explicit. `.env` files are not implicitly loaded; provision environment variables or use Node's environment-file support. Full flags and environment naming remain in the [configuration specification](../cli/setup-reference.md).
