---
id: "architecture-security-architecture"
title: "Security architecture"
description: "Protect storage integrity and query boundaries without confusing them with authorization."
category: "architecture"
audience: ["developers", "architects"]
slug: "/docs/architecture/security-architecture"
order: 25
packages: ["@duraxis/core"]
keywords: ["duraxis", "architecture"]
related: ["architecture-overview", "architecture-package-boundaries"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "architecture"
visibility: "public"
navigationGroup: "architecture"
prerequisites: []
nextSteps: []
---

# Security architecture

Protect storage integrity and query boundaries without confusing them with authorization.

## Decision and implementation

Strict codecs, namespace-bound references, immutable hashes, JSON admission and bounded reads defend interpretation and resource usage. AES-GCM cursors bind continuation to query/generation/scope. Filesystem guards and conditional S3 envelopes protect their operational boundaries.

## Correctness, failure and cost

Checksums are not authentication; namespaces are not tenant authorization against direct storage writers. Restrict directory/bucket access and trust executable configuration/migrations. Redacted secret scans and controlled OIDC publication protect the development pipeline separately.

## Implementation evidence

- [Source](../../packages/core/src/security/storage-key-manager.ts)
- [Tests](../../packages/core/src/__test__/security-hardening.spec.ts)
- [Application model](../product/design-philosophy.md)
- [Operational controls](../operations/README.md)
