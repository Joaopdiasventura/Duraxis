---
id: "architecture-control-head"
title: "Control Head"
description: "Coordinate data publication and record ownership with one authoritative CAS."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/control-head"
order: 16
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

# Control Head

Coordinate data publication and record ownership with one authoritative CAS.

## Decision and implementation

The control envelope distinguishes control revisions from data generations and references immutable ownership/lease/outcome roots. Control-only changes preserve data generations so ordinary read cursors are not invalidated solely by unlock bookkeeping.

## Correctness, failure and cost

Every publisher preserves current control roots and validates the final expected token. Older decoders reject incompatible envelopes. Head conditional mutation is the atomic boundary; immutable preparations may remain orphaned after failed attempts and need a safe reclamation protocol.

## Implementation evidence

- [Source](../../packages/core/src/commit/manifest.ts)
- [Tests](../../packages/core/src/__test__/control-head.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
