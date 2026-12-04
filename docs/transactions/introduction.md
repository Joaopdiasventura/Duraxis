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
nextSteps: ["transactions-transaction-context", "transactions-isolation"]
---

# Transactions

Use database.transaction or orm.transaction to group business changes. A successful conditional head publication makes staged documents, catalog, indexes and metadata visible atomically. Exceptions discard staged changes before known publication. Core retries compatible commit preparation without rerunning arbitrary application callbacks. External network effects are outside this boundary; coordinate them with application idempotency. Start with the executable [Core transaction](../getting-started/quick-start.md).

## Commit related changes together

The [Workspace example](../examples/workspace.ts) creates the owner, project, document, tag and comment in one `orm.transaction` callback. Each repository comes from the callback's manager:

```ts
await orm.transaction(async (manager) => {
  await manager.getRepository(User).insert({ id: "u1", email: "user@example.com" });
  await manager.getRepository(Project).insert({ id: "p1", ownerId: "u1", name: "Project" });
});
```

When the callback completes and commit succeeds, both records become visible. Throwing before publication aborts the transaction: the example deliberately inserts another user and throws, then confirms the user is absent. Let errors propagate out of the callback when the entire operation must roll back. Core's `database.transaction` offers the same boundary around Core collection operations. Continue with [transaction context](transaction-context.md) and [snapshot visibility](isolation.md).
