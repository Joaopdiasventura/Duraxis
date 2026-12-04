---
id: "operations-lifecycle"
title: "Connection lifecycle"
description: "Close the owner that created the connection."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/lifecycle"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-resource-budgets"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Connection lifecycle

createDatabase/createORM own factory-created drivers by default. Supplied driver instances are externally owned unless closeStorage is explicit. Close the runtime in finally, finish transaction streams before closure and await cleanup errors. Nest creates and drains registered connections through application hooks; enableShutdownHooks in bootstrap. Reusing a driver across independent application instances requires a compatible driver ownership model; two Disk opens cannot own the same directory.
