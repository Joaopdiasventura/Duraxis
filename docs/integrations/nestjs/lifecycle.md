---
id: "integrations-nestjs-lifecycle"
title: "Provider and application lifecycle"
description: "Initialize and close connections at the right application boundaries."
category: "integrations"
audience: ["developers", "architects"]
slug: "/docs/integrations/nestjs/lifecycle"
order: 4
packages: ["@duraxis/nestjs"]
keywords: ["duraxis", "integrations"]
related: ["integrations-nestjs-introduction", "integrations-nestjs-connections"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "integrations"
prerequisites: []
nextSteps: []
---

# Provider and application lifecycle

Nest property injection publishes a transaction-manager binding after provider instrumentation succeeds. Transparent proxies access an instance-owned non-enumerable Symbol binding; unmanaged objects cannot inherit readiness. Decorated methods preserve their receiver and must return promises. Invoke them after injection, never from constructors or field initializers. Shutdown rejects new transactions and drains active work; factory-owned drivers close afterward. Monitor shutdown hook errors, including Nest 12 behavior where a resolved app.close need not establish cleanup success.

## Start, test and stop

Enable `app.enableShutdownHooks()` after creating the Nest application, then await `app.listen(...)`. Stop accepting requests and allow active work to drain during shutdown. A factory-created driver is owned by the configured runtime; for a supplied instance, choose ownership explicitly using its close options. Do not close shared storage prematurely while another owner still needs it.

The [HTTP self-test](../../examples/nestjs-http.ts) creates an application, performs requests and awaits `app.close()` in `finally`; the [manual server](../../examples/nestjs-server.ts) stays open until a shutdown signal. A test should initialize the Nest application before invoking decorated methods and close it even when an assertion fails. Constructor or field-initializer invocation precedes provider readiness and fails synchronously rather than running without a transaction.
