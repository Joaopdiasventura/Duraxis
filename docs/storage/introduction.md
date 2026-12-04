---
id: "storage-introduction"
title: "Pluggable storage"
description: "Choose physical persistence independently of the application API."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/introduction"
order: 1
packages: ["@duraxis/core", "@duraxis/storage"]
keywords: ["duraxis", "storage"]
related: ["storage-memory", "storage-disk"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "storage"
prerequisites: []
nextSteps: []
---

# Pluggable storage

Core consumes versioned object reads, conditional mutations and listing through StorageDriver. It requires boundedReads capability. Memory, Disk and S3 implement this contract with different ownership and failure models. Keeping execution above storage allows the same query and ORM code to serve tests, local applications and compatible shared-object deployments. Review driver semantics before moving existing data; interchangeable APIs do not imply interchangeable physical formats.
