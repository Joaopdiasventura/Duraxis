---
id: "website-value-propositions"
title: "Value propositions"
description: "Connect developer outcomes to verified mechanisms."
category: "website"
audience: ["developers", "architects", "content-maintainers"]
slug: "/website-context/value-propositions"
order: 5
packages: []
keywords: ["duraxis", "product-content"]
related: []
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "website-internal"
visibility: "internal"
navigationGroup: "website"
prerequisites: []
nextSteps: []
---

# Value propositions

| Outcome                        | Mechanism                                                  | Evidence                                             |
| ------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------- |
| Control storage architecture   | StorageDriver boundary with official adapters              | [Storage](../docs/storage/introduction.md)           |
| Keep business changes coherent | Snapshot/dependency validation and conditional publication | [Transactions](../docs/transactions/introduction.md) |
| Write typed domain code        | Metadata, repositories and immutable aliases               | [ORM](../docs/orm/introduction.md)                   |
| Avoid eligible document reads  | Required-field/row coverage and encoded keys               | [Coverage](../docs/architecture/index-coverage.md)   |
| Evolve with reviewed history   | Transactional migration artifacts and snapshots            | [Migrations](../docs/migrations/workflow.md)         |
| See execution cost             | EXPLAIN, actual metrics and resource scopes                | [Observability](../docs/operations/observability.md) |

Benefits are conditional on documented API/driver requirements. Quantitative public copy must use benchmark-evidence.json rather than infer performance from architectural diagrams.
