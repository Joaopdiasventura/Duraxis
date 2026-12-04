---
id: "orm-entities"
title: "Entities"
description: "Give domain classes stable collection identities."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/entities"
order: 2
packages: ["@duraxis/orm", "@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-introduction", "orm-columns"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "orm"
prerequisites: []
nextSteps: []
---

# Entities

`@Entity("users")` maps a class to a collection. Decorated properties define columns; `@PrimaryColumn` identifies the primary property. Use one consistent class identity per mapping and pass explicit entities or configured discovery. Enable experimentalDecorators and emitDecoratorMetadata in TypeScript. Entity relationships are loaded only when requested through relation options or join-and-select; they are not automatic recursive fetches. See the [entity example](../examples/standalone.ts).
