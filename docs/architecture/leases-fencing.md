---
id: "architecture-leases-fencing"
title: "Leases and fencing"
description: "Make delayed or revoked owners unable to publish under the protocol."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/leases-fencing"
order: 20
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

# Leases and fencing

Make delayed or revoked owners unable to publish under the protocol.

## Decision and implementation

A transaction renews its lease without shortening expiry and drains renewal before commit. Conditional publication validates the final lease and fencing priority; terminal revocation and committed outcomes use the same control update.

## Correctness, failure and cost

Expiry recovery requires an explicit clock-skew assumption and authoritative CAS revocation/grant. Time passing alone is not an ownership transfer. Unknown acquisitions are reconciled before access, and uncertain commits retain outcome/ownership evidence. Bounded caches and lock counts contain local state.

## Implementation evidence

- [Source](../../packages/core/src/concurrency/ownership-tables.ts)
- [Tests](../../packages/core/src/__test__/control-head.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
