---
id: "storage-disk"
title: "Disk Storage"
description: "Persist self-contained applications with exclusive local database ownership."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/disk"
order: 3
packages: ["@duraxis/core", "@duraxis/storage-disk"]
keywords: ["duraxis", "storage"]
related: ["storage-introduction", "storage-memory"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Disk Storage

Open AsyncDiskStorageDriver with a local directory and await close on shutdown. The driver owns a checksummed journal and immutable sharded object files. Its owner/recovery guards prevent another process from using that directory concurrently. Manual recovery requires verified exclusive access; optional dead-process recovery is limited to explicitly supported local Linux environments. Directory synchronization capability and actual hardware power-loss behavior are distinct. The [complete Disk operating contract](../reference/disk-details.md) specifies guard handling, format compatibility and synchronization.
