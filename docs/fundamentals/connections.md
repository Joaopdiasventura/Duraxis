---
id: "fundamentals-connections"
title: "Named connections"
description: "Separate persistence domains with explicit connection identities."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/connections"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "fundamentals"]
related: ["fundamentals-configuration", "fundamentals-collections"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "fundamentals"
prerequisites: []
nextSteps: []
---

# Named connections

Use one shared configuration with `defaultConnection` and `connections`. `selectDuraxisConnection(config, name)` rejects unknown names. Each named connection needs isolated entity lists/discovery directories; Disk connections need distinct directories. Storage prefixes/namespaces separate logical data but are not authorization controls.

CLI commands select with `--database`. Nest `forFeature`, repository injection and `@Transactional({ connectionName })` must use the same name. A transaction-bound repository executes against that connection's physical transaction; there is no fallback to another connection.

Choose independent connections for genuinely independent commit domains. A transaction on one database does not atomically commit another. See [Nest connections](../integrations/nestjs/connections.md).
