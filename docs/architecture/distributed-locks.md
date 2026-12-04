---
id: "architecture-distributed-locks"
title: "Distributed record locks"
description: "Protect dynamically discovered identities across cooperating writers."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/distributed-locks"
order: 19
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-package-boundaries"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "architecture"
visibility: "public"
navigationGroup: "architecture"
prerequisites: []
nextSteps: []
---

# Distributed record locks

Protect dynamically discovered identities across cooperating writers.

## Decision and implementation

RecordLockManager uses control-head ownership tables and one lease/fencing priority per physical transaction. Automatic pessimistic reads/writes and explicit selection locks validate membership against the protected snapshot.

## Correctness, failure and cost

Wait-Die prevents unbounded cyclic waits, NOWAIT fails and SKIP_LOCKED excludes contended selection candidates. Locks do not protect arbitrary predicate ranges. Reserved metadata and publication checks prevent protocol participants from bypassing ownership through ordinary data writes.

## Implementation evidence

- [Source](../../packages/core/src/concurrency/record-lock-manager.ts)
- [Tests](../../packages/core/src/__test__/ownership-tables.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
