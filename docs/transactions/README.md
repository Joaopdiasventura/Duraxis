---
id: "transactions-readme"
title: "Transactions"
description: "Navigate Duraxis transactions documentation."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions"
order: 8
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-introduction", "transactions-transaction-context"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "transactions"
prerequisites: []
nextSteps: []
---

# Transactions

Choose a topic to move from application decisions to the corresponding implementation and operating contract.

- [Transactions](introduction.md): Publish related database changes as one visible state.
- [Transaction context](transaction-context.md): Use repositories and iterators within the physical transaction that owns them.
- [Snapshots and isolation](isolation.md): Read a coherent committed generation plus your own pending writes.
- [Optimistic concurrency](optimistic-concurrency.md): Allow independent updates while validating observed dependencies.
- [Pessimistic writes](pessimistic-concurrency.md): Protect record identities before using them in guarded updates.
- [Distributed ownership](distributed-concurrency.md): Coordinate cooperating object-storage writers through one conditional control head.
- [Transaction errors](error-handling.md): Choose recovery actions from observed outcomes.
