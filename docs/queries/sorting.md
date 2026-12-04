---
id: "queries-sorting"
title: "Sorting"
description: "Order entity fields and relational output aliases explicitly."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/sorting"
order: 4
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Sorting

Use orderBy(field, "ASC" | "DESC"). Raw aggregate ordering references selected aliases, such as revenue, rather than repeating expression strings. Multiple Core ordering fields are supported. Null compares using existing scalar ordering; descending reverses it. Relational ORDER BY with LIMIT uses a bounded heap and deterministic result-value tie breaks. Without a limit, result sorting consumes budgeted memory. Entity sorts retain their existing configured spill policy; relational sort does not use entity spill stores.
