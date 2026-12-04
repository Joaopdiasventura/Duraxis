---
id: "guides-s3-deployment"
title: "Deploy with Amazon S3"
description: "Keep the engine in the application while using shared conditional object persistence."
category: "guides"
audience: ["developers", "architects"]
slug: "/docs/guides/s3-deployment"
order: 7
packages: ["@duraxis/core"]
keywords: ["duraxis", "guides"]
related: ["guides-rest-api", "guides-document-platform"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Deploy with Amazon S3

Keep the engine in the application while using shared conditional object persistence.

## Scenario and requirements

Cooperating application instances need stable namespaces, trusted writers and bounded I/O.

## Architecture and configuration

Use S3StorageDriver with a pre-existing general-purpose bucket, a dedicated prefix and IAM role credentials. Start from the [working standalone application](../examples/standalone.ts) and [shared configuration](../fundamentals/configuration.md).

## Implementation walkthrough

Copy the configuration example in the S3 guide, supply bucket/region through deployment variables and initialize Core/ORM from shared configuration. Apply migrations with compatible writers coordinated before startup. Do not run the example against cloud storage during documentation verification.

Grant read/conditional-put for data access; separate list/delete maintenance permissions. Keep cursor encryption material stable across application instances.

## Operation and verification

Verify service conditional semantics, request deadlines, lease clock assumptions and unknown-outcome reconciliation. Destructive shared-storage GC is unsupported; listing objects is not proof they can be deleted.

Use [queries](../queries/introduction.md), [transaction errors](../transactions/error-handling.md) and [deployment controls](../operations/deployment.md) when extending this scenario. These guides describe implementation choices, not existing customer deployments.
