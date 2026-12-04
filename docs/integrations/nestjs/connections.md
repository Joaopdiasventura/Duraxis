---
id: "integrations-nestjs-connections"
title: "NestJS connections"
description: "Resolve each repository against the intended database."
category: "integrations"
audience: ["developers", "architects"]
slug: "/docs/integrations/nestjs/connections"
order: 2
packages: ["@duraxis/nestjs"]
keywords: ["duraxis", "integrations"]
related: ["integrations-nestjs-introduction", "integrations-nestjs-transactions"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "integrations"
prerequisites: []
nextSteps: []
---

# NestJS connections

Use the same name in root configuration, forFeature, injection and Transactional options. Shared configuration supports entity lists or bounded discovery; autoLoadEntities combines registered feature entities. Factories create owned drivers; supplied instances require explicit closeStorage if Nest should close them. Root module registration identities keep independent named/default connections distinct across supported Nest majors. Follow the [shared configuration specification](../../cli/setup-reference.md).
