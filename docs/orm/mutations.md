---
id: "orm-mutations"
title: "Repository mutations"
description: "Update selected records with explicit safety and return policies."
category: "orm"
audience: ["developers", "architects"]
slug: "/docs/orm/mutations"
order: 8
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

# Repository mutations

Use updateOne/deleteOne for selectors expected to identify at most one record. Native updateMany/deleteMany and by-ID/batch methods require supported indexed access; an unindexed mutation selector raises IndexRequiredError. Options include maxAffectedRows, returning, signal and locking. returning controls none, IDs or mapped entities. Atomic mode shares a transaction; independent chunked repository operations commit each chunk and cannot be used as a partial commit inside a Core transaction. Selectors overlapping the same identity can be rejected. See [batch operations](../queries/batch-operations.md).

## Bound a batch

With the Workspace comment index beginning with `documentId`, a service can update matching comments and cap the work:

```ts
const result = await orm
  .getRepository(Comment)
  .updateMany({ documentId: "d1" }, { body: "Reviewed" }, { maxAffectedRows: 1 });
console.log(result.modifiedCount); // 1 in the Workspace fixture
```

An unindexed selector is rejected rather than silently scanning the collection. Set a limit suitable for the request and handle a limit or validation failure as an unsuccessful operation, not as a partially successful update. Use a transaction-scoped repository to combine atomic changes with other writes. Chunked execution is appropriate only when independent chunk commits and their recovery are acceptable; earlier chunks can remain committed if a later chunk fails. See [batch operations](../queries/batch-operations.md) for the available policies and result shapes.
