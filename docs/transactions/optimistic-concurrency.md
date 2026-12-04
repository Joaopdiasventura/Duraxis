---
id: "transactions-optimistic-concurrency"
title: "Optimistic concurrency"
description: "Allow independent updates while validating observed dependencies."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/optimistic-concurrency"
order: 4
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-introduction", "transactions-transaction-context"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Optimistic concurrency

Optimistic is the default. Core records point and write dependencies and compares them with the current published view before CAS. Compatible unrelated commits can rebase; conflicting records, absence/ABA uncertainty, predicate observations and catalog changes may reject the transaction. Catch TransactionConflictError outside the callback. Retry only a deliberately repeatable complete business operation, with a bounded policy and idempotent external effects. The engine does not silently replay callbacks.
