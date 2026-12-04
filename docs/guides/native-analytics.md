---
id: "guides-native-analytics"
title: "Process data with native aggregates"
description: "Compute application summaries with fewer object reads."
category: "guides"
audience: ["developers", "architects"]
slug: "/docs/guides/native-analytics"
order: 9
packages: ["@duraxis/core"]
keywords: ["duraxis", "guides"]
related: ["guides-rest-api", "guides-document-platform"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Process data with native aggregates

Compute application summaries with fewer object reads.

## Scenario and requirements

Comment counts and per-document metrics must reflect pending writes and respect result budgets.

## Architecture and configuration

Use typed raw Query Builder outputs backed by Core aggregation and a covering composite index. Start from the [working standalone application](../examples/standalone.ts) and [shared configuration](../fundamentals/configuration.md).

## Implementation walkthrough

Run the standalone example: nodeId selection, COUNT(*), WHERE documentId and GROUP BY nodeId. Add sum/avg for numeric fields, HAVING on output aliases and ORDER BY plus LIMIT for Top-K. Inspect EXPLAIN before relying on index-only eligibility.

Use streamRaw inside an active transaction for incremental results, and actual query metrics for measured document reads.

## Operation and verification

Hash grouping and DISTINCT grow with cardinality until budget failure; SUM/AVG are compensated floating-point calculations. Index-only status is a proof, not a guarantee for every sparse/legacy data shape.

Use [queries](../queries/introduction.md), [transaction errors](../transactions/error-handling.md) and [deployment controls](../operations/deployment.md) when extending this scenario. These guides describe implementation choices, not existing customer deployments.
