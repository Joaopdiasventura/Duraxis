---
id: "operations-upgrades"
title: "Upgrade procedures"
description: "Review independently versioned APIs and physical formats together."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/upgrades"
order: 15
packages: ["@duraxis/core"]
keywords: ["duraxis", "operations"]
related: ["operations-deployment", "operations-lifecycle"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "operations"
visibility: "public"
navigationGroup: "operations"
prerequisites: []
nextSteps: []
---

# Upgrade procedures

Use the CLI compatibility resolver or inspect package dependency/peer ranges, then pin a lockfile. Read each changed package changelog, compare persisted format requirements and back up before migration. Upgrade all cooperating writers before enabling a new control/metadata format. Existing migration metadata requires Core versions capable of reserved full-tree entries; downgrades are not assumed safe. CLI upgrade updates dependencies, not database bytes or migration checksum history. The [compatibility record](../reference/compatibility.md) centralizes maturity and baseline versions.
