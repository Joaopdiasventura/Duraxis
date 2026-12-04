---
id: "storage-amazon-s3"
title: "Amazon S3 Storage"
description: "Use shared object persistence with conditional publication and explicit permissions."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/amazon-s3"
order: 4
packages: ["@duraxis/core", "@duraxis/storage-s3"]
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

# Amazon S3 Storage

S3StorageDriver owns its AWS SDK v3 client and accepts bucket, prefix, client region/endpoint options and request budgets. Use a pre-existing general-purpose bucket and the default credential provider chain. Each mutation uses conditional ETag semantics and protected format-2 envelopes/tombstones. S3-compatible services must satisfy the same semantics independently. Mutating timeouts remain unknown and are not blindly replayed. Listing/deletion are separate permissions. Destructive shared-storage GC remains unsupported because distributed snapshot/preparation protection is not established. See [S3 deployment](../guides/s3-deployment.md) and [format/authorization details](../reference/s3-details.md).
