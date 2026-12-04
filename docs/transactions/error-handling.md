---
id: "transactions-error-handling"
title: "Transaction errors"
description: "Choose recovery actions from observed outcomes."
category: "transactions"
audience: ["developers", "architects"]
slug: "/docs/transactions/error-handling"
order: 7
packages: ["@duraxis/core"]
keywords: ["duraxis", "transactions"]
related: ["transactions-introduction", "transactions-transaction-context"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "transactions"
prerequisites: []
nextSteps: []
---

# Transaction errors

TransactionConflictError means dependencies could not be validated; a bounded business retry may be appropriate. LockUnavailableError and deadlock-prevention/ownership errors end protected work according to the lock policy. ResourceExhaustedError and OperationCancelledError indicate budget/cancellation failures. CommitOutcomeUnknownError means publication may have succeeded: retain the transaction identity and reconcile through getCommitStatus/resolveCommitOutcome before repeating a non-idempotent operation. TransactionStateError and Nest context errors indicate lifetime misuse. See [unknown outcomes](../operations/unknown-outcomes.md) and the [error reference](../reference/errors.md).
