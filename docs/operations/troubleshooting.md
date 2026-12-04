---
id: "operations-troubleshooting"
title: "Troubleshooting"
description: "Diagnose the failing boundary before applying a remedy."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/troubleshooting"
order: 14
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

# Troubleshooting

OWNERSHIP_CONFLICT: inspect actual Disk ownership and recovery guards; never force an automatic unlock. IndexRequiredError: add an appropriate index or choose a supported access path. TransactionalProviderNotReadyError: use managed Nest class providers and invoke after injection. Cursor failures: check keyring, query/generation/scope and lifetime. ResourceExhaustedError: inspect cardinality and the relevant budget rather than suppressing results. Migration checksum/drift errors: restore the immutable artifact or resolve drift through reviewed changes; never rewrite applied history to conceal it.
