---
id: "queries-filtering"
title: "Filtering"
description: "Describe selective predicates with validated field types."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/filtering"
order: 3
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Filtering

Core predicates include comparison (eq/ne/gt/gte/lt/lte), IN, isNull, isMissing, AND, OR and NOT. Query Builder maps property/qualified paths to physical fields and validates values. Missing is not explicit null. Existing scalar comparison semantics apply, including ordered typed index keys; do not assume every SQL three-valued predicate rule. Predicate depth, node counts and IN sizes are bounded. Retain residual predicates when an index covers only part of a query.
