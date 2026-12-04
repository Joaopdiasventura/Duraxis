---
id: "guides-reservations"
title: "Build a reservation service"
description: "Enforce capacity with a protected record update."
category: "guides"
audience: ["developers", "architects"]
slug: "/docs/guides/reservations"
order: 3
packages: ["@duraxis/core"]
keywords: ["duraxis", "guides"]
related: ["guides-rest-api", "guides-document-platform"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Build a reservation service

Enforce capacity with a protected record update.

## Scenario and requirements

Concurrent requests must not allocate more units than a known resource owns.

## Architecture and configuration

Use an inventory-like capacity document and a pessimistic write transaction. One identity represents the capacity being guarded. Start from the [working core application](../examples/core.ts) and [shared configuration](../fundamentals/configuration.md).

## Implementation walkthrough

Run the protected-update function in the Core example. Read the capacity record, validate available units and update it in the same PESSIMISTIC_WRITE callback. Record the reservation in another collection within that callback after validating its schema.

Use a primary identity to lock absence when creating a capacity record. Treat LockUnavailableError as a contention result and apply a bounded request policy.

## Operation and verification

WAIT/Wait-Die policies prevent indefinite lock cycles, not arbitrary predicate phantoms. Add an application idempotency key for retryable requests and reconcile uncertain publication before charging a customer.

Use [queries](../queries/introduction.md), [transaction errors](../transactions/error-handling.md) and [deployment controls](../operations/deployment.md) when extending this scenario. These guides describe implementation choices, not existing customer deployments.
