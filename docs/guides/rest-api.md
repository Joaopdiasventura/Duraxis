---
id: "guides-rest-api"
title: "Build a REST API"
description: "Expose typed persistence through a Node HTTP boundary."
category: "guides"
audience: ["developers", "architects"]
slug: "/docs/guides/rest-api"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "guides"]
related: ["guides-document-platform", "guides-reservations"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Build a REST API

Expose typed persistence through a Node HTTP boundary.

## Scenario and requirements

Users and projects need validated writes, consistent reads and explicit error responses.

## Architecture and configuration

Use standalone ORM with Disk for one self-contained service, or the Nest adoption path for controller-based applications. Start from the [working standalone application](../examples/standalone.ts) and [shared configuration](../fundamentals/configuration.md).

## Implementation walkthrough

Create a User repository after initialization. In a POST handler validate the transport payload, await repository.insert and return a DTO. In GET use findById and map null to 404. Use createQueryBuilder for bounded listing; route cursor failures and ResourceExhaustedError to explicit client/service errors, without exposing storage keys.

The complete ORM example supplies the repository lifecycle. Put domain invariants spanning collections in orm.transaction and use the callback manager. Return from a service only after awaited persistence completes.

## Operation and verification

Keep the generated shared configuration, apply migrations before serving traffic and close ORM after draining requests. HTTP retries require idempotency; unknown commits must be reconciled.

Use [queries](../queries/introduction.md), [transaction errors](../transactions/error-handling.md) and [deployment controls](../operations/deployment.md) when extending this scenario. These guides describe implementation choices, not existing customer deployments.

## Working HTTP application

The [complete Node HTTP example](../examples/rest-api.ts) starts a local server, validates a small user payload, commits a record, verifies GET through a real request and closes the server/database. Compile it with the shared TypeScript settings and run the emitted file. It uses an ephemeral loopback port and Memory for validation. Replace the driver with a configured factory for persistence; add application authentication, domain conflict responses and unknown-outcome reconciliation before exposing a service.
