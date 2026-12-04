---
id: "orm-relationships"
title: "Relationships"
description: "Query related domain records through native indexed joins."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/relationships"
order: 5
packages: ["@duraxis/orm", "@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-introduction", "orm-entities"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Relationships

ManyToOne names an explicit foreign-key property; OneToMany names its inverse property. OneToOne distinguishes owning options from an inverse selector. ManyToMany uses a JoinTable on one owner. All entities in the relationship graph must be registered.

```ts
@ManyToOne(() => User, { foreignKey: "userId", onDelete: "RESTRICT" })
user!: User;
```

This member belongs inside a registered entity with a matching `userId` column and referenced User primary type. Referential actions are enforced by Core. Use CASCADE or SET_NULL only when their effect matches the domain and schema allows it. Explicit joins and nested hydration compile into the same Core operators; see [join semantics](../queries/joins.md).
