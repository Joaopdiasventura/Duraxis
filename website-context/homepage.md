---
id: "website-homepage"
title: "Homepage editorial content"
description: "Publishable semantic sections backed by implemented capabilities."
category: "website"
audience: ["developers", "architects", "content-maintainers"]
slug: "/"
order: 15
packages: []
keywords: ["duraxis", "product-content"]
related: []
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Homepage editorial content

## Your application. Your storage. Your database.

Section ID: `hero`

**The embedded database framework for TypeScript.**

Bring a transactional engine, typed ORM, native queries, migrations and pluggable storage into your Node.js application.

Start with Core, standalone repositories or NestJS. Keep the engine in the application and choose the storage architecture that fits your deployment.

Capabilities: `embedded-engine`, `typed-orm`. Semantic asset: `hero-visual`.

Evidence and related documentation: [docs/getting-started/introduction.md](../docs/getting-started/introduction.md). [Start building](../docs/getting-started/introduction.md).

```bash
npx --package @duraxis/cli@latest duraxis init
```

## Persistence as part of your application

Section ID: `product-introduction`

**One framework, several adoption paths.**

Build data-driven applications without operating a separate Duraxis database server.

Core executes the same transactions and queries underneath ORM and NestJS. Shared configuration and CLI tooling connect initialization, migrations and runtime ownership.

Capabilities: `embedded-engine`, `project-cli`. Semantic asset: `embedded-engine`.

Evidence and related documentation: [docs/product/overview.md](../docs/product/overview.md). [Explore Duraxis](../docs/product/overview.md).

## Own the architecture behind your data

Section ID: `why-duraxis`

**Choose the mechanisms your service needs.**

Combine storage flexibility with explicit consistency, typed code and inspectable execution.

Define domain records, protect business changes and inspect native plans. Match the driver to the operational requirements instead of replacing application persistence APIs for every deployment.

Capabilities: `pluggable-storage`, `atomic-publication`, `query-observability`. Semantic asset: `architecture-overview`.

Evidence and related documentation: [docs/product/why-duraxis.md](../docs/product/why-duraxis.md). [See why Duraxis](../docs/product/why-duraxis.md).

## From domain types to native results

Section ID: `developer-experience`

**Typed repositories and immutable queries.**

Define entities, compose inferred aliases and run grouped queries through public TypeScript APIs.

Repository methods and Query Builder translate application paths into the native engine. Numeric aggregates accept numeric fields; raw result aliases retain their inferred names and scalar nullability.

Capabilities: `typed-orm`, `query-builder`, `generated-values`. Semantic asset: `developer-experience`.

Evidence and related documentation: [docs/getting-started/standalone.md](../docs/getting-started/standalone.md). [Build with ORM](../docs/getting-started/standalone.md).

```ts
const rows = await comments
  .createQueryBuilder("comment")
  .select({ nodeId: "comment.nodeId" })
  .count("*", "count")
  .where("comment.documentId", "eq", "document-1")
  .groupBy(["comment.nodeId"])
  .getRawMany();
```

This query uses the Comment repository defined in the [complete ORM example](../docs/examples/standalone.ts).

## Your storage remains a choice

Section ID: `pluggable-storage`

**Memory. Disk. Amazon S3.**

Select physical persistence while retaining one application development model.

Use fresh Memory fixtures for tests, exclusive local Disk for self-contained applications and conditional S3 objects for cooperating instances. Each adapter retains its documented durability and recovery semantics.

Capabilities: `memory-storage`, `disk-storage`, `s3-storage`. Semantic asset: `storage-architecture`.

Evidence and related documentation: [docs/storage/choosing-a-driver.md](../docs/storage/choosing-a-driver.md). [Choose your storage](../docs/storage/choosing-a-driver.md).

## Publish business changes together

Section ID: `transaction-engine`

**Snapshots, dependency validation and record ownership.**

Keep related records, indexes and schema changes coherent under the selected transaction model.

Optimistic validation supports compatible independent work. Pessimistic write contexts protect known identities through leases and fencing. Unknown publication responses are reconciled with evidence rather than assumed rolled back.

Capabilities: `atomic-publication`, `snapshots`, `record-locks`, `outcome-reconciliation`. Semantic asset: `transaction-flow`.

Evidence and related documentation: [docs/transactions/introduction.md](../docs/transactions/introduction.md). [Explore transactions](../docs/transactions/introduction.md).

## Compute in the database engine

Section ID: `native-query-engine`

**Indexed joins and grouped aggregates.**

Filter related records and produce native results before entity hydration.

Covering indexes can avoid document GETs; ordered grouping emits completed groups incrementally; late materialization fetches surviving candidates. Bounded hash and Top-K state make execution cost explicit.

Capabilities: `native-joins`, `native-aggregations`, `index-only`, `streaming`. Semantic asset: `query-engine`.

Evidence and related documentation: [docs/queries/introduction.md](../docs/queries/introduction.md). [Query with Duraxis](../docs/queries/introduction.md).

## Fit persistence to the service

Section ID: `infrastructure-flexibility`

**Keep operating conditions explicit.**

Move from isolated tests to persistent deployments with a consistent framework.

Database execution stays in Node.js while storage authorization, ownership, deadlines and resource budgets match the chosen driver. A compatible API is not a promise that every driver has identical failure semantics.

Capabilities: `pluggable-storage`, `resource-management`. Semantic asset: `storage-architecture`.

Evidence and related documentation: [docs/operations/deployment.md](../docs/operations/deployment.md). [Plan deployment](../docs/operations/deployment.md).

## Measure work avoided

Section ID: `performance-evidence`

**Evidence you can inspect.**

In the recorded 10K Memory grouped workload, covering execution eliminated 10,000 document GETs.

Logical GETs fell from 10,664 to 486. The archive supplies dataset, runtime, shared-host conditions, three samples and comparator details. SDK-fixture S3 results remain separate from real AWS claims.

Capabilities: `index-only`, `query-observability`. Semantic asset: `performance-visual`.

Evidence and related documentation: [docs/performance/aggregations.md](../docs/performance/aggregations.md). [Read the evidence](../docs/performance/aggregations.md).

## Understand the guarantees

Section ID: `engineering-architecture`

**Follow the source and tests.**

Inspect conditional publication, immutable B+Trees, snapshots, leases and recovery.

Each architectural guide connects a developer benefit to the implementation decision, correctness invariant, failure path and performance cost. Historical hardening reports remain accessible alongside current operating guidance.

Capabilities: `atomic-publication`, `leases-fencing`, `resource-management`. Semantic asset: `architecture-overview`.

Evidence and related documentation: [docs/architecture/README.md](../docs/architecture/README.md). [Explore the engine](../docs/architecture/README.md).

## One persistence lifecycle

Section ID: `framework-ecosystem`

**Core, ORM, NestJS, CLI and migrations.**

Initialize, query, evolve and operate through connected packages.

Choose application-facing APIs without importing unnecessary layers. Versioned migrations and centralized configuration support reviewed deployment, while independent package manifests state actual compatibility.

Capabilities: `typed-orm`, `nestjs-integration`, `schema-migrations`, `project-cli`. Semantic asset: `package-ecosystem`.

Evidence and related documentation: [docs/product/ecosystem.md](../docs/product/ecosystem.md). [Explore the ecosystem](../docs/product/ecosystem.md).

## Build around real requirements

Section ID: `application-use-cases`

**Document platforms, reservations and inventory.**

Use practical implementation guides to connect domain invariants to storage and transaction choices.

Walk through comment aggregates, protected capacity updates, indexed maintenance and self-contained services. These are buildable scenarios, not claims of existing customer deployments.

Capabilities: `native-aggregations`, `record-locks`, `batch-mutations`. Semantic asset: `developer-experience`.

Evidence and related documentation: [docs/guides/README.md](../docs/guides/README.md). [Find a guide](../docs/guides/README.md).

## Inspect. Build. Contribute.

Section ID: `open-source`

**Open source under ISC.**

Read the engine, reproduce measurements and help improve the framework.

The repository contains application APIs, driver conformance tests, architecture decisions, security records and benchmark implementations. Contributions preserve correctness, evidence and package boundaries.

Capabilities: `embedded-engine`. Semantic asset: `package-ecosystem`.

Evidence and related documentation: [docs/contributing/workflow.md](../docs/contributing/workflow.md). [Contribute to Duraxis](../docs/contributing/workflow.md).

## Build your first Duraxis application

Section ID: `final-call-to-action`

**Choose the path that fits your code.**

Start with an executable Core, ORM or NestJS application and choose storage deliberately.

The official scoped CLI creates a shared configuration. Documentation carries the examples, operating contracts and evidence needed to move beyond the quick start.

Capabilities: `project-cli`, `embedded-engine`. Semantic asset: `developer-experience`.

Evidence and related documentation: [docs/getting-started/introduction.md](../docs/getting-started/introduction.md). [Start building](../docs/getting-started/introduction.md).
