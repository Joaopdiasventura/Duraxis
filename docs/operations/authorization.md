---
id: "operations-authorization"
title: "Storage authorization"
description: "Provision permissions separately from collection names."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/authorization"
order: 5
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-lifecycle"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Storage authorization

Disk roots and ancestors must be trusted and inaccessible to concurrent external writers. S3 uses its default AWS credential chain; prefer short-lived IAM role credentials. Grant data access to the dedicated prefix and separate list/delete maintenance privileges. Conditional ETags, checksums and envelope key bindings do not authenticate a malicious authorized writer. An S3-compatible endpoint needs independent correctness verification. No built-in multi-tenant access-control service is implied by a namespace.
