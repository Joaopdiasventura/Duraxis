---
id: "orm-repositories"
title: "Repositories"
description: "Keep service code typed and transaction-aware."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/repositories"
order: 4
packages: ["@duraxis/orm", "@duraxis/core"]
keywords: ["duraxis", "orm"]
related: ["orm-introduction", "orm-entities"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Repositories

`orm.getRepository(User)` provides insert, save, update, upsert, delete, find, findOne, findById, count, relations and createQueryBuilder. Use findById for identities and indexed predicates for selective reads. Repository count uses native aggregation when eligible. getCount on joined entity queries counts distinct root identities; native raw COUNT(*) counts joined rows. Get transaction-scoped repositories from the callback manager, not from a previously captured standalone repository. See [transactions](../transactions/transaction-context.md).
