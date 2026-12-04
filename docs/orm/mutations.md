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
