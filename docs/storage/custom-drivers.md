---
id: "storage-custom-drivers"
title: "Custom Storage Drivers"
description: "Integrate existing object storage while preserving engine consistency."
category: "storage"
audience: ["developers", "architects"]
slug: "/docs/storage/custom-drivers"
order: 5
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

# Custom Storage Drivers

Implement StorageDriver from @duraxis/storage: get returns isolated bytes plus an opaque current version or null; put/delete obey explicit conditions; list returns deterministic live objects. Advertise boundedReads only when maxBytes is enforced safely. Preserve key identity, cancellation, version uniqueness across replacement/deletion/recreation and mutation uncertainty. Optional iteration, ownership verification, close and metrics have typed contracts. Run the internal conformance suite while developing in this repository and add independent-writer/fault-injection tests. Passing a few point operations does not establish distributed correctness. See [the storage contract](../architecture/storage-contract.md).
