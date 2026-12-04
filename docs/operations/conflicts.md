---
id: "operations-conflicts"
title: "Conflict handling"
description: "Make bounded business retries explicit."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/conflicts"
order: 9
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

# Conflict handling

Catch TransactionConflictError outside the transaction. Re-read and recompute only when the entire operation is safe to repeat; keep external side effects idempotent. Instrument conflict rates and consider pessimistic ownership for contended known identities. Predicate and catalog dependencies can conservatively reject otherwise disjoint-looking changes. Lock timeout, deadlock prevention, resource failure and unknown commit outcome require different responses; do not turn every error into an unbounded retry loop.
