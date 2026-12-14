# CPSE implementation audit

CPSE (`classic-v1`) remains the only functional strategy. No public configuration, persistence identity, serialized representation or migration was introduced.

## Boundaries

- `physical/contracts/` contains explicit signatures using shared domain models. Contracts import no strategies, security adapters or composition code; strategy IDs are generic strings.
- `physical/strategies/classic/` owns record codecs, page codecs, family-specific metadata envelopes, physical reference grammar and classic page policy. Shared tree algorithms, ordering, search and structural validation remain in `indexes/bptree/`.
- `physical/composition/` builds an immutable namespace context at the database root. Scoped transactions, stores, verification and maintenance carry that context. Offline verification has a namespace traversal context and its existing integrity-verification database root.
- `physical/compatibility/` preserves historical helpers and constructor defaults, including standalone custom node IO and the original namespace-based node-store constructor. Generic `indexStorage()` requires an association and never chooses CPSE. Internal batches inherit their parent's representation and resolved policy.
- Namespace admission and logical-key security are independent shared utilities. `StorageKeyManager` only adapts its historical API; CPSE never calls it to create a strategy or interpret references.

Physical record write plans own cache identity, encoding reservations, writer choice, byte encoding and reference creation. Generic commit preparation retains staging, retry caching, conditional writes and publication. Projection plans supply metadata ranges, absolute authenticated field ranges and decoding. Shared materialization retains cost comparisons, scheduling, coalescing, cancellation, cache policy and the original resource/I/O counters. No shared executor interprets segmented headers or directories.

Metadata models remain shared; CPSE alone writes/reads identities, versions, checksums and persisted envelopes. The historical atomic-head model remains compatible. CAS, fencing, ownership decisions, outcome reconciliation and bounded storage reads remain shared. Migration snapshots/history stay package-local; driver envelopes, ownership and journals remain driver-owned. GC restrictions are unchanged.

The public schema helper facade delegates decoding separately from shared schema utilities, preventing a runtime path from CPSE through schema utilities back into composition. Existing helper/type exports remain intact.

## Compatibility and limits

The page codec/read hard limit and configurable page-size upper bound are **1 MiB**. Defaults remain **64 KiB and 32 keys**. Large-page tests cover writes, cache reads, bounded reads, validation and default-size rejection. Cross-version qualification additionally exercises pages above 64 KiB in both directions.

[Golden fixtures](../../packages/core/src/__test__/fixtures/cpse/README.md) remain unchanged. Their byte equality, reference integrity and no-write reopen assertions are retained. The qualification script checks baseline -> CPSE -> baseline -> CPSE on Memory, Disk and S3 test transport, for JSON and mixed records, plus public export equality, transaction evidence, rollback, index changes, conversion and integrity. Set test-only `CPSE_BASELINE_CORE_PATH` to a built ESM bundle from commit `4f0e72b5f4c444f49ed4f89122e5a50cf7dc8195`, then run `node scripts/qualify-cpse-compatibility.mjs` after building.

Architecture tests enforce import boundaries, approved compatibility entry points, domain-only contracts, absence of representation assumptions and CPSE-to-composition cycles. Instrumented strategies disable implicit runtime defaults and observe foreground, coordination, maintenance and recovery calls. A synthetic projection plan verifies nonzero metadata/field offsets and non-JSON decoding without introducing a functional storage engine.

## Qualification

The complete suite passed with two workers: **1,120 passed, 56 skipped** (108 passing files, two skipped). The existing infrastructure/platform/package-manager skips remain; live S3 was not run. An initial concurrent packaging/test run hit two timeouts; both cases passed serially and the complete bounded-worker rerun passed without increasing timeouts.

Monorepo builds and type checks passed. Nine packed packages passed external ESM, CommonJS, TypeScript, NestJS and CLI migration/setup checks. All six database interoperability cases and the large-page interoperability case passed. Formatting, documentation links and whitespace checks passed. Golden fixtures, dependency manifests and public entry-point exports are unchanged. No compatibility deviations were introduced.

[Benchmark measurements](../../benchmarks/results/cpse-boundaries.json) compare the pinned baseline with the working tree using existing validation, document-path, optimizer, mutation and adaptive-materialization workloads. Both implementations use the same Node runtime, Memory driver, data and options, in alternating fresh processes. A 20% median latency increase is the investigation threshold. Driver counters are measured Memory I/O, not S3 billing evidence. No performance improvement is claimed.

Duplicate reference inspection and per-read decoder closures introduced during extraction were removed. Final sweep outliers were investigated with paired alternating measurements on the same datasets; their largest median increase was 1.8%, and no sustained material regression was reproduced. All 48 materialization cases retained identical physical byte and request counts.
