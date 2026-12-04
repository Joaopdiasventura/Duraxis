---
id: "operations-deployment"
title: "Deploy a Duraxis application"
description: "Choose a driver-specific ownership model before serving requests."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/deployment"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-lifecycle", "operations-resource-budgets"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Deploy a Duraxis application

Initialize a runtime-owned driver through shared configuration. For Disk, provision one trusted local directory per owner and drain before replacement. For S3, provision the bucket/prefix, IAM and compatible conditional semantics. Apply migrations once under coordinated deployment before starting runtime validate mode. Set resource and request deadlines from measured workload requirements. Use the driver-specific backup/restore procedure and rehearse reopening before rollout.
