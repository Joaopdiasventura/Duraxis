---
id: "transactions-introduction"
title: "Transactions"
description: "Publish related database changes as one visible state."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/introduction"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-transaction-context", "transactions-isolation"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "transactions"
prerequisites: []
nextSteps: []
---

# Transactions

Use database.transaction or orm.transaction to group business changes. A successful conditional head publication makes staged documents, catalog, indexes and metadata visible atomically. Exceptions discard staged changes before known publication. Core retries compatible commit preparation without rerunning arbitrary application callbacks. External network effects are outside this boundary; coordinate them with application idempotency. Start with the executable [Core transaction](../getting-started/quick-start.md).
