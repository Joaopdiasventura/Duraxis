---
id: "orm-generated-values"
title: "Generated values"
description: "Let the engine supply identities and lifecycle timestamps."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/generated-values"
order: 6
packages: ["@duraxis/orm", "@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-introduction", "orm-entities"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "orm"
prerequisites: []
nextSteps: []
---

# Generated values

`PrimaryGeneratedColumn("uuid")`, `"uuidv7"` and `"increment"` generate supported primary types. `CreateDateColumn` uses the engine clock and is immutable; `UpdateDateColumn` updates on writes. Defaults may be literals or supported declarative expressions such as `{ kind: "now" }`. JSON default objects are independently cloned for records. Explicit values remain subject to type and rule validation. Increment allocation is transactional and may conflict under contention; never infer gap-free business numbering from an identifier strategy.
