---
id: "architecture-query-planner"
title: "Rule-based query planner"
description: "Select useful access without hiding the resulting work."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/query-planner"
order: 7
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

# Rule-based query planner

Select useful access without hiding the resulting work.

## Decision and implementation

PredicateAnalyzer extracts constraints; AccessPathEnumerator considers primary, unique, compound-range and set paths. RuleBasedPlanner prioritizes restrictive indexed access, then complete coverage and compatible ordering. Residual predicates remain unless safely eliminated.

## Correctness, failure and cost

Plan selection is deterministic and does not depend on invented statistics. Coverage cannot omit relevant sparse rows. EXPLAIN exposes selected indexes, aggregate strategy, document requirements, sorting and materialization. Incorrect supplied aggregate plans are rejected against the logical query.

## Implementation evidence

- [Source](../../packages/core/src/query/planner/rule-based-planner.ts)
- [Tests](../../packages/core/src/__test__/query-planner.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
