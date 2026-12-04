---
id: "transactions-isolation"
title: "Snapshots and isolation"
description: "Read a coherent committed generation plus your own pending writes."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/isolation"
order: 3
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

# Snapshots and isolation

An optimistic transaction captures its view and overlays inserts, updates and deletes. Queries, joins and aggregates share that view; committed entries shadowed by writes are excluded. Commit checks observed dependencies, written identities, catalog changes and active ownership. Predicate observation can conservatively conflict with a data-generation change. This is not a claim of unrestricted serializability or range locking. Pessimistic contexts capture their protected view after initial ownership acquisition; optional snapshot advancement has additional guards.
