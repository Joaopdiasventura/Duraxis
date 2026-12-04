---
id: "transactions-pessimistic-concurrency"
title: "Pessimistic writes"
description: "Protect record identities before using them in guarded updates."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/pessimistic-concurrency"
order: 5
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-introduction", "transactions-transaction-context"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "transactions"
prerequisites: ["transactions-introduction", "transactions-isolation"]
nextSteps: ["transactions-distributed-concurrency", "transactions-error-handling"]
---

# Pessimistic writes

Pass `{ concurrency: TransactionConcurrency.PESSIMISTIC_WRITE }` to a Core/ORM transaction. Identity reads and writes acquire automatic record ownership. Explicit lockRecord and transaction-bound query locking also exist. WAIT uses bounded waits and Wait-Die ordering; NOWAIT fails promptly; SKIP_LOCKED supports selection semantics rather than point locking.

Acquire a known inventory/reservation identity, validate availability and update within that protected context. Locks cover identities, including absence, not all future records matching a predicate. Read [distributed ownership](distributed-concurrency.md) before changing lease recovery settings.
