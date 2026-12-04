---
id: "queries-batch-operations"
title: "Batch operations"
description: "Process selected updates with bounded admission and explicit commit boundaries."
category: "queries"
audience: ["developers", "architects"]
slug: "/docs/queries/batch-operations"
order: 10
packages: ["@duraxis/core", "@duraxis/orm"]
keywords: ["duraxis", "queries"]
related: ["queries-introduction", "queries-query-builder"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "queries"
prerequisites: []
nextSteps: []
---

# Batch operations

Native mutation methods separate candidate selection, locking/revalidation, changes and referential effects. maxAffectedRows is an invocation safety limit. returning: "ids" avoids retaining mapped entities; returning: "entities" returns protected pre-delete or post-update values. Atomic execution provides one transaction. Chunked repository mode commits independently in order; later failure leaves previous chunks committed and duplicates across chunks apply again. Core transactions accept atomic mode only. Keep chunk size within pending-write and working-memory limits, and use idempotent job checkpoints for application-level restartability.
