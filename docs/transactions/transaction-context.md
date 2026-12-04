---
id: "transactions-transaction-context"
title: "Transaction context"
description: "Use repositories and iterators within the physical transaction that owns them."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/transaction-context"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-introduction", "transactions-isolation"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "transactions"
prerequisites: ["transactions-introduction"]
nextSteps: ["transactions-isolation"]
---

# Transaction context

Core callbacks receive Transaction; ORM callbacks receive a manager that creates transaction-bound repositories. Nest uses its context manager and injected proxies to resolve the active connection. Do not keep a callback repository for later work or return a live stream to consume after commit. Await every operation. Nested ORM transactions and Nest propagation are distinct mechanisms; use the integration appropriate to your application and follow [Nest transactions](../integrations/nestjs/transactions.md).

## Keep work within the callback

```ts
await orm.transaction(async (manager) => {
  const documents = manager.getRepository(Document);
  await documents.update("d1", { content: "Published", metadata: { reviewed: true } });
  const updated = await documents.findById("d1");
  console.log(updated?.content); // Published, before commit
});
```

This uses the document created by [Workspace](../examples/workspace.ts). Reads through `documents` include the pending update. A repository captured from `orm.getRepository` is not automatically the callback's repository; use `manager.getRepository` for every operation that belongs in the transaction. Consume any stream inside the callback and await it before returning. A later failure rolls back this update with the other staged writes.
