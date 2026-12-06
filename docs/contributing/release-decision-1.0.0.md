<p align="center">
  <img src="../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Duraxis 1.0.0 release decision and evidence

Evidence reviewed on 2026-12-06 (America/Sao_Paulo), starting from repository commit `65bc315e64f8210c19a7cb9d0dfb507fa98462e9`. This record reconciles publication with the earlier readiness recommendation. It is an evidence reconciliation, **not a retroactive GO decision or a new release authorization**. The [scope contract](release-scope-1.0.0.md) defines technical boundaries; the [original validation record](release-validation-1.0.0.json) and [historical reports](../engineering-reports/README.md) retain their original findings.

## Publication and decision trail

All nine public package manifests and changelogs identify 1.0.0. The following GitHub release records and npm registry metadata independently confirm publication; npm metadata includes integrity values and advertises provenance attestations. This review did not cryptographically verify those attestations or equate them with security approval.

| Package                         | GitHub release                                                                                        | npm registry record                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `@duraxis/cli@1.0.0`            | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/cli%401.0.0)            | [Metadata](https://registry.npmjs.org/@duraxis%2fcli)            |
| `@duraxis/core@1.0.0`           | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/core%401.0.0)           | [Metadata](https://registry.npmjs.org/@duraxis%2fcore)           |
| `@duraxis/migrations@1.0.0`     | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/migrations%401.0.0)     | [Metadata](https://registry.npmjs.org/@duraxis%2fmigrations)     |
| `@duraxis/nestjs@1.0.0`         | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/nestjs%401.0.0)         | [Metadata](https://registry.npmjs.org/@duraxis%2fnestjs)         |
| `@duraxis/orm@1.0.0`            | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/orm%401.0.0)            | [Metadata](https://registry.npmjs.org/@duraxis%2form)            |
| `@duraxis/storage@1.0.0`        | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/storage%401.0.0)        | [Metadata](https://registry.npmjs.org/@duraxis%2fstorage)        |
| `@duraxis/storage-disk@1.0.0`   | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/storage-disk%401.0.0)   | [Metadata](https://registry.npmjs.org/@duraxis%2fstorage-disk)   |
| `@duraxis/storage-memory@1.0.0` | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/storage-memory%401.0.0) | [Metadata](https://registry.npmjs.org/@duraxis%2fstorage-memory) |
| `@duraxis/storage-s3@1.0.0`     | [Release](https://github.com/Joaopdiasventura/Duraxis/releases/tag/%40duraxis/storage-s3%401.0.0)     | [Metadata](https://registry.npmjs.org/@duraxis%2fstorage-s3)     |

The release/registry timestamps fall on 2026-12-05 in America/Sao_Paulo (2026-12-06 UTC). [Release PR #66](https://github.com/Joaopdiasventura/Duraxis/pull/66) was merged by `Joaopdiasventura` at 2026-12-05 21:17:02 -03:00 into `9b44e18bc54a190914ff7667cc400ca7a8ce3606`. Its body and the package changelogs still contain the earlier NO-GO language. There were no PR conversation comments when inspected.

The merge and successful publication establish the actions taken. They do not establish why the maintainer proceeded despite the qualification recommendation. No formal superseding decision, security approval or explicit acceptance of those risks was found in the inspected release PR, changelogs, readiness records or execution metadata. **Accepted risks and authorization rationale remain unconfirmed.** The maintainer must confirm the intended disposition of each outstanding gate and record any evidence-backed risk acceptance; this review does not supply that decision.

## Stable scope and operational boundaries

The published public API baseline is 1.0.0, with independent package versioning and semantic-versioning commitments described in [compatibility](../reference/compatibility.md). The stable persistence baseline consists of the distinct V1 families in the [physical format contract](../architecture/physical-formats.md), not a promise that every storage representation is interchangeable. All 0.x releases are beta; use fresh Disk directories or S3 namespaces. No beta conversion or universal logical data export/import API is supplied.

- Stable S3 operation supports **one owning runtime per namespace**, with concurrent requests and transactions inside that runtime. Interrupted or ambiguous ownership requires the [documented offline recovery](../operations/s3-offline-recovery.md); do not delete ownership claims or infer automatic takeover.
- Multi-runtime S3 requires explicit `experimentalMultiRuntime: true` and remains experimental despite sharing the stable V1 format.
- Destructive S3 garbage collection is unsupported. Retained history, outcomes and obsolete objects can accumulate; inventory does not authorize deletion or indiscriminate lifecycle expiration.
- Distributed HA, automatic failover, replication, horizontal engine scaling and multi-region coordination are unsupported as stable capabilities. Distributed reclamation is planned, not available stable functionality.
- Transaction isolation follows the [snapshot/dependency/record contract](../transactions/isolation.md); universal serializable isolation is not guaranteed. Process termination testing does not establish universal power-loss durability.

## Verified automated validation

The original [2026-12-05 execution record](release-validation-1.0.0.json) records local build/type/declaration, test, artifact, external-consumer, documentation, audit and secret-scan results, including 872 tests passed and 46 skipped. Its recommendation remains **NO-GO**. This review preserves those bytes and does not recreate missing raw logs as new evidence.

Later hosted execution metadata for the release commit provides additional, bounded evidence:

| Evidence                                                                                                  | Observed result                                                                                      |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [Main push CI run 47586922771](https://github.com/Joaopdiasventura/Duraxis/actions/runs/47586922771)      | `changes`, `quality-security`, Linux `validate`, Windows `compatibility` and `ci-gate` all succeeded |
| [Release run 47587082410](https://github.com/Joaopdiasventura/Duraxis/actions/runs/47587082410)           | `mode`, full Windows validation and `publish` succeeded; `version` was skipped in publication mode   |
| [Full Windows job](https://github.com/Joaopdiasventura/Duraxis/actions/runs/47587082410/job/145884633427) | Build, typecheck, full test command and packed external-consumer command steps succeeded             |
| External S3 job in that release run                                                                       | **Skipped**, providing no real AWS qualification                                                     |

These are inspected GitHub job/step conclusions, not a reconstruction of test-level output or proof that every optional test ran. The workflow definition alone is not execution evidence. This closes the historical absence of successful hosted CI evidence for that release commit; it does not close unrelated external gates or certify this corrective change.

## External qualification and unresolved gates

No successful real AWS qualification was established from the inspected evidence. Local SDK fixtures/HTTP simulators do not qualify AWS ownership, conditional writes, SSE, IAM, restoration behavior, latency or billing. The release's external S3 skip must remain visible.

Pending evidence includes the dedicated authorized AWS qualification described in the [scope recommendation](release-scope-1.0.0.md#remaining-blockers-and-release-recommendation), deployment-specific filesystem/device durability where claimed, and administrator verification of environment protection, required checks, secret push protection and all nine npm Trusted Publisher bindings. Registry provenance metadata is available; independent attestation verification remains pending in this review. Successful publication does not certify every remote protection setting.

The [current ruleset review](ci-cd.md#repository-rules-and-administrator-review) verifies a subset of repository settings and identifies the pre-merge `npm` deployment concern. It does not establish complete release-control qualification. No independent security sign-off or generalized production-readiness approval has been verified.

## Follow-up decisions and roadmap

Maintainer confirmation is needed for the rationale/disposition of the original NO-GO recommendation, explicit risk acceptance if any, and the evidence required before making deployment-specific readiness claims. Until recorded, publication status and the stable API/format scope must be communicated alongside the unresolved qualification limits.

The [existing roadmap](release-scope-1.0.0.md#roadmap-additional-capabilities) covers distributed snapshot/preparation protection and reclamation, multi-instance qualification, operational recovery/export tooling and realistic capacity/performance work. These are future engineering directions without promised dates, not newly accepted stable capabilities or commitments made by this record. Known defects within stable scope remain defects; unsupported features cannot be used to relabel failures of supported contracts.
