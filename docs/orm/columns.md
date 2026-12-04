---
id: "orm-columns"
title: "Columns"
description: "Express persistence rules next to domain properties."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/columns"
order: 3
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

# Columns

`@Column({ type, required, nullable, ...constraints })` describes storage rather than inferring every rule from a TypeScript annotation. `@PrimaryColumn({ type })` supplies an explicit identity. A nullable TypeScript type should agree with nullable schema settings. Use immutable columns for values that must not change after insertion. Column definitions also accept defaults, generated strategies and update rules under their specialized restrictions. The [API reference](../reference/orm-api.md) lists exact option types.
