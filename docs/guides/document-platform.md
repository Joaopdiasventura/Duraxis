---
id: "guides-document-platform"
title: "Build a document platform"
description: "Store collaboration metadata and native per-node comment counts."
category: "guides"
audience: ["developers", "architects"]
slug: "/docs/guides/document-platform"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "guides"]
related: ["guides-rest-api", "guides-reservations"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Build a document platform

Store collaboration metadata and native per-node comment counts.

## Scenario and requirements

Projects own documents; comments refer to document/node identities; tags connect discoverable content.

## Architecture and configuration

ORM relationships, a composite Comment(documentId,nodeId) index, native joins and raw aggregates share one transaction engine. Start from the [working standalone application](../examples/standalone.ts) and [shared configuration](../fundamentals/configuration.md).

## Implementation walkthrough

Use the executable standalone Comment mapping. Save comments through repositories, then select nodeId, count rows, filter documentId and groupBy nodeId. Add HAVING for active nodes and limit after aggregate ordering. Register Project/User entities when adding ownership foreign keys.

Read related entities with explicit joins or relations options. Use raw COUNT(*) when counting joined comments, and getCount when counting distinct root documents.

## Operation and verification

Choose required indexed keys to make row coverage provable. Use authorization in application services; a namespace or projectId index is not an access-control boundary.

Use [queries](../queries/introduction.md), [transaction errors](../transactions/error-handling.md) and [deployment controls](../operations/deployment.md) when extending this scenario. These guides describe implementation choices, not existing customer deployments.
