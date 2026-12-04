---
id: "operations-backup-recovery"
title: "Backup and recovery"
description: "Restore a consistent storage view and verify it before serving traffic."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/backup-recovery"
order: 8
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

# Backup and recovery

For Disk, close the owning application, preserve the complete directory/journal/object state and restore under exclusive ownership on a compatible filesystem/format. Test reopen and integrity checks on the restored copy. For S3, coordinate writers and capture a consistent namespace view according to your storage backup process; arbitrary per-object rollback/version copying can violate ETag/ABA and control-head assumptions. There is no universal online backup/restore API. Separate a known coherent snapshot backup from an inventory of objects, and rehearse transaction outcome reconciliation.
