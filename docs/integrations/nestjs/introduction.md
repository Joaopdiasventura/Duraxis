---
id: "integrations-nestjs-introduction"
title: "NestJS integration"
description: "Bring the same persistence model into injected application services."
category: "integrations"
audience: ["developers", "architects"]
slug: "/docs/integrations/nestjs/introduction"
order: 1
packages: ["@duraxis/nestjs"]
keywords: ["duraxis", "integrations"]
related: ["integrations-nestjs-connections", "integrations-nestjs-transactions"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "integrations"
prerequisites: []
nextSteps: []
---

# NestJS integration

Register a root connection with DuraxisModule.forRoot/forRootAsync and expose entities through forFeature. Inject repositories with InjectDuraxisRepository. The [complete Nest application](../../getting-started/nestjs.md) includes module registration, transaction decorators and shutdown. Services remain ordinary Nest class providers; constructor calls are too early for transactional instrumentation. DEFAULT, REQUEST and TRANSIENT scope support is exercised in provider regression tests.
