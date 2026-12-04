---
id: "architecture-bplus-tree"
title: "Copy-on-write B+Tree"
description: "Retain readable snapshots while indexes change."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/bplus-tree"
order: 5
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

# Copy-on-write B+Tree

Retain readable snapshots while indexes change.

## Decision and implementation

The B+Tree builds replacement nodes on modified paths and preserves unchanged subtrees. Split and merge operations maintain ordered leaves and branch separator invariants. Roots identify immutable generations, and bounded node caches reduce repeated reads.

## Correctness, failure and cost

Old roots remain readable until safe reclamation. Node integrity, ordering and structural validation fail on malformed objects. Updates cost path reads/writes rather than rewriting the entire tree; fanout, caches and batch mutation shape affect I/O.

## Implementation evidence

- [Source](../../packages/core/src/indexes/bptree/bptree.ts)
- [Tests](../../packages/core/src/indexes/__test__/bptree.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
