---
id: "operations-security-practices"
title: "Application and storage security"
description: "Align access controls with the real trust boundary."
category: "operations"
audience: ["developers", "architects"]
slug: "/docs/operations/security-practices"
order: 4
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

# Application and storage security

Treat executable config, migration callbacks and custom adapters as trusted code. Grant backing-directory/bucket access only to protocol participants. Apply authorization in application services and use accessScope/cursor binding where relevant. Namespaces isolate logical keys, not hostile writers with raw storage access. Validate transport input before repository writes; document admission adds schema and JSON safety. Keep credentials out of CLI arguments/config literals. See the [current security specification](production-hardening.md) and [historical reviews](../engineering-reports/README.md).

## Prepare and verify a deployment

Authenticate callers and authorize each operation in the service layer before invoking a repository. Give the application identity only the storage permissions needed for its namespace, and isolate administrative listing or deletion privileges. Store credentials and cursor keys in the deployment's secret mechanism, not source files or CLI arguments. Review migrations and executable configuration as code with the same privileges as the application.

Verify that an unauthorized caller cannot access another tenant through either a normal read or a cursor continuation. Verify that a separate identity cannot write database objects directly. Enable logging for authentication failures and administrative changes without logging secrets or cursor tokens. For S3, follow the [driver deployment requirements](../guides/s3-deployment.md); for local Disk, protect the entire directory and its ownership guards.
