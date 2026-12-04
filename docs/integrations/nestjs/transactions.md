---
id: "integrations-nestjs-transactions"
title: "Declarative transactions"
description: "Keep service operations and raw iteration bound to an active physical transaction."
category: "integrations"
audience: ["developers", "architects"]
slug: "/docs/integrations/nestjs/transactions"
order: 3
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

# Declarative transactions

Transactional supports REQUIRED, REQUIRES_NEW, SUPPORTS, MANDATORY, NOT_SUPPORTED and NEVER. NESTED, custom timeout and nondefault/nonsnapshot isolation are explicitly rejected. Method options override class options. Participating failures can mark rollback-only; noRollbackFor changes rollback classification, not arbitrary data errors or the validity of a physical context. Await repository calls and consume streamRaw before closure. Read-only contexts reject mutations. Mixed ORM/Nest transaction entry is rejected. Named connections and suspended-parent deadlock prevention retain their existing rules. See [the API reference](../../reference/nestjs-api.md).
