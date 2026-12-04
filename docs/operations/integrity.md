---
id: "operations-integrity"
title: "Data integrity"
description: "Verify reachable state using bounded checks."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/integrity"
order: 6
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

# Data integrity

Use verifyIntegrity and verifyHistory under an administrative traversal budget. Strict decoders validate format, namespace references, document/index consistency and immutable hashes. Budget exhaustion or cancellation is not evidence of corruption; rerun with an appropriate controlled budget. Preserve suspect data for diagnosis instead of rewriting checksums. Integrity validates bytes and structure under the documented protocol, not the honesty of a writer authorized to replace every object.
