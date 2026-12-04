---
id: "reference-errors"
title: "Application error reference"
description: "Map explicit failures to deliberate application recovery."
category: "reference"
audience: ["developers", "architects"]
slug: "/docs/reference/errors"
order: 2
packages: ["@duraxis/core"]
keywords: ["duraxis", "reference"]
related: ["reference-compatibility", "reference-metadata"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "api-reference"
visibility: "public"
navigationGroup: "reference"
prerequisites: []
nextSteps: []
---

# Application error reference

| Error or category                                                       | Response                                                              |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| TransactionConflictError                                                | Bounded, repeatable business retry after re-read                      |
| CommitOutcomeUnknownError                                               | Reconcile transaction identity; retain unknown without evidence       |
| ResourceExhaustedError                                                  | Inspect cardinality/budget; no silent truncation                      |
| OperationCancelledError                                                 | Close owned work and propagate cancellation                           |
| IndexRequiredError                                                      | Design an indexed selector rather than forcing a full mutation scan   |
| ForeignKeyViolationError family                                         | Correct schema/reference or handle a domain constraint                |
| UniqueIndexViolationError                                               | Handle the domain uniqueness conflict                                 |
| TransactionStateError / TransactionContextClosedError                   | Correct lifetime/await/iterator usage                                 |
| LockUnavailableError / DeadlockPreventionError / LockOwnershipLostError | End protected work; follow the contention policy                      |
| StorageError                                                            | Inspect typed code, ownership and uncertainty at the adapter boundary |

Exact constructors, fields and exported names appear in the generated package references. Catch typed errors where the corresponding package exports them; do not match incidental message text as a stable protocol. Never classify an uncertain mutation as rolled back merely because an exception occurred.
