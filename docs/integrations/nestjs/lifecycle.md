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
