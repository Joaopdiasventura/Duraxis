---
id: "orm-introduction"
title: "Typed persistence with ORM"
description: "Map domain objects to the native transaction and query engine."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/introduction"
order: 1
packages: ["@duraxis/orm", "@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-entities", "orm-columns"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "orm"
prerequisites: []
nextSteps: []
---

# Typed persistence with ORM

The ORM adds metadata, entity mapping, repositories and typed query composition. It does not replace Core transaction or index execution. Use `createORM(config)` to initialize a configured runtime, retrieve repositories after initialization, and close the ORM in finally. Transaction callbacks receive an OrmTransactionManager whose repositories share one Core transaction. Follow the [standalone adoption path](../getting-started/standalone.md) for an executable application.
