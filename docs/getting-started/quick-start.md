---
id: "getting-started-quick-start"
title: "Core quick start"
description: "Create, query and transact on document collections."
category: "getting-started"
audience: ["developers", "architects"]
slug: "/docs/getting-started/quick-start"
order: 3
packages: ["@duraxis/core"]
keywords: ["duraxis", "getting-started"]
related: ["getting-started-introduction", "getting-started-installation"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Core quick start

Create, query and transact on document collections. This complete example uses a fresh Memory driver and closes its owned resources.

## Install and run

```bash
npm install @duraxis/core @duraxis/storage-memory
npm install --save-dev typescript @types/node
```

Use the [TypeScript settings](installation.md), save the following as `src/main.ts`, compile with `npx tsc` and run `node dist/main.js`. For a generated project, start with `npx --package @duraxis/cli@latest duraxis init` and select this adoption path.

```ts
import assert from "node:assert/strict";
import { createDatabase, defineDuraxisConfig, TransactionConcurrency } from "@duraxis/core";
import { MemoryStorageDriver } from "@duraxis/storage-memory";

const config = defineDuraxisConfig({ driver: () => new MemoryStorageDriver() });
const database = await createDatabase(config);
try {
  await database.defineCollection({
    name: "projects",
    fields: {
      id: { type: "string", primary: true },
      available: { type: "number", required: true, integer: true, min: 0 },
    },
    indexes: [],
  });
  await database.transaction(async (tx) => {
    await tx.insertDocument("projects", { id: "project-1", available: 3 });
  });
  await database.transaction(
    async (tx) => {
      const project = await tx.getDocument("projects", "project-1");
      if (!project || typeof project.available !== "number" || project.available < 1)
        throw new Error("No capacity available");
      await tx.updateDocument("projects", "project-1", { available: project.available - 1 });
    },
    { concurrency: TransactionConcurrency.PESSIMISTIC_WRITE },
  );
  assert.equal((await database.getDocument("projects", "project-1"))?.available, 2);
  const counts = await database.aggregateAll({
    collection: "projects",
    relational: { select: [{ type: "aggregate", function: "count", field: "*", alias: "count" }] },
  });
  assert.equal(counts[0]?.count, 1);
  console.log("Core example passed");
} finally {
  await database.close();
}
```

The same [executable source](../examples/core.ts) is compiled and run during documentation example validation. Memory data is scoped to this application. For persistence use the [Disk application](../guides/disk-applications.md) or [S3 deployment](../guides/s3-deployment.md).

## Extend the application

[Repositories](../orm/repositories.md), [indexes](../fundamentals/indexes.md), [relationships](../orm/relationships.md), [queries](../queries/query-builder.md) and [migrations](../migrations/workflow.md) build on these definitions. Validate transport input, handle [transaction errors](../transactions/error-handling.md) and preserve [lifecycle ownership](../operations/lifecycle.md).
