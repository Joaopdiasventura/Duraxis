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
prerequisites: ["orm-introduction"]
nextSteps: ["orm-columns", "orm-generated-values"]
---

# Entities

`@Entity("users")` maps a class to a collection. Decorated properties define columns; `@PrimaryColumn` identifies the primary property. Use one consistent class identity per mapping and pass explicit entities or configured discovery. Enable experimentalDecorators and emitDecoratorMetadata in TypeScript. Entity relationships are loaded only when requested through relation options or join-and-select; they are not automatic recursive fetches. See the [entity example](../examples/standalone.ts).

## Map and register a class

The [Workspace model](../examples/workspace-model.ts) gives the user collection a stable identity and makes email unique:

```ts
@Entity("workspace_users")
export class User {
  @PrimaryColumn({ type: "string" }) id!: string;
  @Column({ type: "string", required: true, unique: true }) email!: string;
  @Column({ type: "boolean", default: true }) active!: boolean;
}
```

Import the decorators from `@duraxis/orm`, register `User` in the configuration's `entities` list and initialize the ORM before requesting a repository. An insert with an ID and email receives `active: true`; a duplicate email is rejected. TypeScript property declarations alone do not create schema rules: the decorator options are the persistence contract. See [columns](columns.md) for nullability and JSON, and use a [migration](../migrations/workflow.md) when changing an existing collection.
