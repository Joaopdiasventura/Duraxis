---
id: "operations-unknown-outcomes"
title: "Unknown commit outcomes"
description: "Reconcile durable evidence before repeating a business action."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/unknown-outcomes"
order: 10
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-lifecycle"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Unknown commit outcomes

A timed-out conditional publication may have committed. Preserve CommitOutcomeUnknownError transaction identity, query getCommitStatus or resolveCommitOutcome and retain unknown when evidence is inconclusive. Durable outcome roots survive checkpoints and logical ownership cleanup, but missing/expired transient evidence never proves rollback. Use application idempotency for payments, notifications or other nontransactional effects. Durable outcome evidence is retained without automatic pruning, so plan for its storage growth.
