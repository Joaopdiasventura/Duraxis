---
id: "queries-pagination"
title: "Cursor pagination"
description: "Page entity queries while binding continuation to a consistent query."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/pagination"
order: 5
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Cursor pagination

Core queryPage and ORM getPage return rows/entities plus nextCursor. Cursor data is AES-256-GCM authenticated and encrypted, bound to query, namespace, generation and configured access scope. Use a stable keyring across instances/restarts when continuation must survive them. Joined entity pages paginate complete roots rather than cutting a to-many graph. Relational aggregation explicitly rejects cursors; use streaming or limit for raw results. Follow [cursor security](../cursor-security.md) for key rotation and lifetime.
