---
id: "storage-choosing-a-driver"
title: "Choose a storage driver"
description: "Select ownership, persistence and operations to fit the deployment."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/choosing-a-driver"
order: 6
packages: ["@duraxis/core", "@duraxis/storage"]
keywords: ["duraxis", "storage"]
related: ["storage-introduction", "storage-memory"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "storage"
prerequisites: []
nextSteps: []
---

# Choose a storage driver

| Driver | Best starting fit                      | Ownership and operations                                            |
| ------ | -------------------------------------- | ------------------------------------------------------------------- |
| Memory | isolated tests and ephemeral workloads | process-local, volatile, bounded object storage                     |
| Disk   | self-contained persistent service      | one owner per local directory; journal recovery; graceful close     |
| S3     | cooperating application instances      | conditional object service, shared protocol, IAM and reconciliation |
| Custom | existing specialized storage           | verified bounded reads, versions and conditional semantics          |

Use driver factories for runtime-owned resources. Treat migration/export/import as an application operation when changing physical formats; switching an import statement does not convert existing bytes. Review [deployment](../operations/deployment.md), [compatibility](../reference/compatibility.md) and measured workloads for the chosen driver.
