---
id: "operations-cursor-security"
title: "Cursor operations"
description: "Keep continuation confidential and bound to the intended query."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/cursor-security"
order: 7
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

# Cursor operations

Cursors use AES-256-GCM authenticated encryption, not plaintext signing. The legacy cursorSigningKey name supplies key material for derivation; cursorEncryption supplies a rotating keyring. Default random per-instance material is unsuitable for restart-surviving shared continuation. Provision stable keys securely, retain old keys for the continuation window and avoid logging opaque cursor contents as identifiers. Generation, query, namespace and access-scope binding reject mismatched continuation. The [cursor specification](cursor-specification.md) defines the complete format and rotation rules.
