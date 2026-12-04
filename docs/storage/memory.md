---
id: "storage-memory"
title: "Memory Storage"
description: "Run isolated, deterministic application tests without persistent infrastructure."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/memory"
order: 2
packages: ["@duraxis/core", "@duraxis/storage-memory"]
keywords: ["duraxis", "storage"]
related: ["storage-introduction", "storage-disk"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Memory Storage

Create one MemoryStorageDriver per fixture or independent database. It is volatile and process-local. maxStoredBytes, maxEntries and maxObjectBytes bound retained objects. Data remains available when reopening Core against the same live driver instance, but disappears when that memory is released. It is not shared persistence between CLI invocations. See [Memory testing](../guides/memory-testing.md) and the [storage API](../reference/storage-memory-api.md).
