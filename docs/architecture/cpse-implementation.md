# CPSE implementation audit

The [architecture reference](physical-storage-strategies.md) is implemented with CPSE (`classic-v1`) as the only strategy. There are no persistence compatibility deviations.

## Composition and lifetime

The existing immutable, namespace-scoped `StorageKeyManager` constructs the internal strategy once. A database already carries that same object through transactions, scoped storage, queries, recovery, coordination, verification, and GC. This preserves constructor signatures and avoids introducing public strategy parameters. Independent runtimes have independent reference adapters; immutable codec components may be shared.

B+Tree stores carry an immutable internal symbol association with their index component. Caches and batch stores inherit it. The public `BPlusTreeNodeIO` interface remains unchanged; standalone implementations retain the classic defaults. There is no process-wide mutable registry.

## Dependency inventory

| Persisted family / path                                | Boundary and ownership                                                                                                                                                                                                                                         |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON and segmented records                             | `physical/classic-record-storage.ts` delegates to the unchanged segmented implementation and the extracted full-document decoder. Commit preparation retains staged bytes, logical-key classification, resource reservations, and retry caching.               |
| Projection reads                                       | Materializer delegates directory decoding, header interpretation, field offsets, and authenticated field decoding. Scheduling, coalescing, cost comparisons, cancellation, cache reservations, and read accounting remain in execution.                        |
| Primary, secondary and foreign-key reads               | Use the namespace record and reference contracts, including index rebuilds, constraint checks, and integrity verification.                                                                                                                                     |
| B+Tree pages                                           | Existing `bptree-codec.ts` is the sole codec implementation. Stores, caches, staging, tree sizing and validators use the inherited index component. Logical key/value encodings and ordering helpers remain shared algorithm utilities.                        |
| Page policies                                          | CPSE resolves the existing defaults and overrides. Batch trees inherit both representation and resolved parent limits. Codec hard limits remain unchanged.                                                                                                     |
| Staged pages                                           | CPSE preserves the historical encoded envelope in staged clones, including its resource-accounting shape; it does not replace that clone with a decoder round trip.                                                                                            |
| Physical references                                    | `StorageKeyManager` remains the single authority for its existing object/commit/index grammar and namespace validation. CPSE composes its bound methods and the extracted node-store reference implementation. Digest checks remain on actual persisted bytes. |
| Manifest, embedded catalog and atomic head             | Existing implementation moved into the classic metadata codec; domain types, defaults and historical entry points remain in `commit/manifest.ts`. Publication and CAS remain shared orchestration.                                                             |
| Commit history                                         | Classic pure encode/decode functions; shared `readCommitRecord` retains bounded I/O, namespace validation and digest verification before decoding. Recovery, history traversal, checkpointing and GC use that reader.                                          |
| Locks and leases                                       | Existing envelope codec extracted; ownership validation, expiration decisions, fencing and publication remain in coordination. Internal trees inherit the namespace component.                                                                                 |
| Terminal outcomes                                      | Existing text representation extracted; transaction validation and outcome lookup remain shared. Internal trees inherit the namespace component.                                                                                                               |
| Statistics                                             | Existing persistence codec composed into metadata. Runtime planning receives the namespace metadata component; collection, lifecycle and optimizer objectives remain unchanged. Standalone internal planning-service construction keeps classic defaults.      |
| Sequence metadata                                      | Strict UTF-8 decoding behind its family contract. Existing logical validation and resource-aware `encodeDocument` staging remain unchanged.                                                                                                                    |
| Idempotency receipts                                   | Dedicated codec preserves the original nonfatal UTF-8 decoding and JSON writer. Retention, transaction identity and reconciliation remain shared.                                                                                                              |
| Schema snapshots / migration history                   | Owned by `packages/migrations/src/schema.ts` and `runner.ts`; canonical interchange, history identity and validation remain package-local. Their Core operations use the same runtime strategy. No reverse dependency was added.                               |
| Driver envelopes, ownership, journals, recovery guards | Remain driver-owned. Disk and S3 implementations were not modified.                                                                                                                                                                                            |
| Cursors, plans, schema signatures and tooling JSON     | Separate public/logical representations, unchanged.                                                                                                                                                                                                            |

Direct record/page codec call sites were searched across all Core source files, not only foreground query paths. Remaining calls outside `physical/` are codec implementation bodies and compatibility entry points. The remaining `bptree-codec` imports in tree algorithms and transaction admission use logical encoding and ordering helpers, not page serialization.

## Compatibility evidence

[Golden fixtures](../../packages/core/src/__test__/fixtures/cpse/README.md) pin the pre-refactoring implementation. The conformance suite checks both directions for deterministic codecs, fixed baseline control-head revisions, namespace/digest rejection, staging, inherited policies, limits, and baseline database reopen/update/rollback/recovery. Opening and reading the baseline fixtures performs no writes.

`node scripts/qualify-cpse-compatibility.mjs` additionally runs baseline -> CPSE -> baseline -> CPSE with sequential owners on Memory, Disk, and the existing S3 test transport. It checks public runtime export equality, JSON/mixed reads and writes, index changes, rollback, conversion, commit evidence, history and integrity. Set the test-only `CPSE_BASELINE_CORE_PATH` environment variable to an ESM bundle built from commit `4f0e72b5f4c444f49ed4f89122e5a50cf7dc8195`, then run after `pnpm build`. Keep that bundle in its original package or where its existing dependencies resolve.

Live S3 qualification requires the existing opt-in infrastructure and was not run. Platform-dependent, optional Nest CLI, and package-manager-dependent test skips remain subject to the existing release qualification policy.

## Performance qualification

Node v24.21.0, Windows x64, Intel Core 5 120U, Memory driver; baseline Core 1.1.2 at the commit above. No concurrent benchmark workloads. A 20% median latency increase is the investigation threshold, chosen before repeated comparisons; small-run timings are treated as noise, not as performance improvements.

The existing optimizer and mutation benchmarks ran before and after with 100 records, five samples, and three optimizer warmups. Existing document-validation compares both bundles with 50 iterations, five repeats, and 1,000 warmups. Document paths use three fresh-process repetitions in alternating order, 100 operations and 256/32,768-byte payloads, with the existing Inspector allocation sampler. Repeated adaptive-materialization results and compact measurements are recorded in [cpse-qualification.json](../../benchmarks/results/cpse-qualification.json). Driver counters are measured test-driver I/O, not S3 billing evidence.

The adaptive sweep uses five alternating process runs, 100 samples and 50 warmups per case, plus 1,000 initial warmups. All 48 cases retain identical storage-request and byte counts. One sweep timing exceeded the threshold; a targeted follow-up kept the same dataset and measured that case with five runs, 1,000 initial warmups, 100 further warmups and 500 samples. Its adaptive median was 0.5385 ms baseline / 0.5367 ms CPSE; the full-read and selective-control medians were within 7%. No sustained material regression was reproduced. Document-path median regressions were at most 2.4%; apparent speedups are not claimed as a feature.

## Final validation

- `pnpm build` and `pnpm typecheck:only`: passed across the monorepo.
- `pnpm test:run`: 1,112 passed, 56 skipped; 105 passing files and two skipped files. The ten new CPSE conformance cases passed.
- Cross-version qualification: all six driver/dataset combinations passed in both directions, with unchanged runtime exports.
- `pnpm pack:check:built`: nine tarballs validated, including external ESM, CommonJS, TypeScript, NestJS and CLI migration/setup smoke tests; nothing published.
- Documentation links and `git diff --check`: passed.
- Formatting of all changed/new implementation, test, fixture, qualification and audit files: passed. Global `pnpm format:check` flags only the supplied, untouched `physical-storage-strategies.md` reference.

Remaining qualification limits are the existing skipped infrastructure/platform/package-manager cases above. No live S3 performance or billing claim is made.
