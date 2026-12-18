<p align="center">
  <img src="../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Physical storage strategies

**Status:** Implemented for CPSE; qualification limits are recorded in [the implementation audit](cpse-implementation.md).
This document records the original CPSE extraction decision. The subsequent opt-in
APSE implementation and its limits are documented in [APSE architecture](apse/README.md).

**Scope:** Internal Core refactoring; stable V1 persistence compatibility  
**Initial implementation:** Classic Physical Storage Engine (CPSE)

## Context

Duraxis currently persists application records as JSON or optional segmented records, B+Tree pages as JSON containing encoded keys and values, and control, catalog, commit and recovery metadata using their respective stable representations.

These physical representations are currently distributed across the Core. Record encoding is coupled to commit preparation, selective materialization knows the segmented record representation, B+Tree sizing depends on the existing page codec, and reference validation contains format-specific rules. Administrative and recovery paths also consume persisted representations.

This coupling makes it difficult to evolve physical storage independently of transaction processing, query execution, schema management and storage drivers.

The decision is to introduce an internal Strategy Pattern boundary and encapsulate the existing physical behavior as the **Classic Physical Storage Engine (CPSE)**. CPSE is the current stable implementation, not a deprecated or experimental engine.

This refactoring is a prerequisite for a possible future **Adaptive Physical Storage Engine (APSE)**. APSE is not part of this implementation.

## Goals

- Separate logical database operations from physical representation and physical page policy.
- Encapsulate the existing stable persistence behavior behind internal, composable contracts.
- Keep CPSE as the sole functional and default physical strategy.
- Preserve existing public APIs, configuration, persisted bytes, storage identities and operational guarantees.
- Ensure that foreground, background and administrative operations resolve the same physical strategy.
- Establish reusable compatibility and conformance tests for future implementations.
- Allow future physical strategies to be developed independently without duplicating the logical database engine.

## Non-goals

This refactoring does not introduce:

- APSE implementation, placeholders, experimental adapters or an APSE selection option.
- New binary record, page, reference or metadata formats.
- Entity physical manifests, adaptive fanout, new compression or physical cost models.
- Changes to query optimizer objectives, defaults or existing cost estimates.
- New persisted strategy markers, format identifiers, namespace layouts or format versions.
- Automatic conversion, physical migration commands, index rebuilds or data rewrites.
- Changes to storage driver envelopes, journal formats, ownership or conditional operation semantics.
- Destructive S3 garbage collection or distributed coordination capabilities.
- Public strategy extension APIs, custom strategy plugins or new published packages.
- Removal or deprecation of JSON or segmented records.

Existing behavior remains authoritative wherever this document does not specify an internal architectural boundary.

## Architecture decision

Separate the logical engine, physical strategy and storage driver into three layers.

```mermaid
flowchart TD
    A[ORM / NestJS / CLI / Core API] --> B[Logical Database Engine]
    B --> C[PhysicalStorageStrategy]
    C --> D[Classic Physical Storage Engine]
    D --> E[Record representation]
    D --> F[Index page representation and policy]
    D --> G[Metadata representation]
    D --> H[Physical reference representation]
    E --> I[StorageDriver]
    F --> I
    G --> I
    H --> I
```

The diagram represents architectural dependencies, not an obligation for codecs to perform I/O directly. Pure codecs operate on bytes and values; shared stores, transaction coordinators and execution contexts perform storage operations through the appropriate scoped driver.

| Layer                     | Owns                                                                                                                                       | Does not own                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Logical database engine   | Schema semantics, normalization, constraints, query execution, B+Tree algorithms, transactions, atomic publication, recovery orchestration | Codec-specific byte layouts                                                          |
| Physical storage strategy | Encoding, decoding, representation-specific inspection, reference metadata, existing page policy, format-specific validation               | Transaction isolation, storage credentials, ownership acquisition, CAS orchestration |
| Storage driver            | Byte persistence, bounded reads, native ranges, conditional operations, durability and driver-specific ownership                           | Record schemas, query semantics, B+Tree ordering                                     |

The query optimizer remains separate from the physical strategy. Existing rule-based, cost-based and shadow execution behavior is preserved. CPSE does not acquire adaptive physical behavior as a side effect of this refactoring.

## Classic Physical Storage Engine

CPSE encapsulates the current stable Core persistence behavior, including:

| Concern                   | CPSE behavior                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| Application records       | Existing JSON writer by default                                                                |
| Segmented records         | Existing opt-in `recordFormat: "segmented"`, including mixed JSON/segmented reads              |
| B+Tree pages              | Existing stable JSON V1 node codec                                                             |
| Index keys and values     | Existing ordered key encodings, hexadecimal keys and Base64 values in persisted pages          |
| Page policy               | Existing limits, sizing, split and merge behavior                                              |
| Physical references       | Existing key grammar, namespace restrictions, digests and segmented reference metadata         |
| Metadata                  | Existing control head, manifest, commit and other applicable Core representations              |
| Selective materialization | Existing authenticated directory and field-range reads, including fallback and resource limits |
| Statistics                | Existing collection and index statistics, lifecycle and cost estimates                         |

The internal name `classic-v1` identifies the implementation in code and diagnostics only. It does not introduce a new persisted format identity or change any existing identity.

CPSE is a composition of the current implementations. It must not contain a second copy of the existing database algorithms or codecs.

## Internal strategy contract

The root strategy is a composition boundary, not a universal serialization interface. The following TypeScript is illustrative; concrete signatures must reuse existing domain types and resource contracts where possible.

```typescript
interface PhysicalStorageStrategy {
  readonly id: string;
  readonly records: RecordStorageStrategy;
  readonly indexes: IndexStorageStrategy;
  readonly metadata: MetadataStorageStrategy;
  readonly references: PhysicalReferenceStrategy;
}
```

Only contracts backed by existing behavior are introduced in this refactoring. Add narrower interfaces as each existing dependency is extracted; do not require speculative layout compilation, compression, binary accessors or optimization methods merely to anticipate APSE.

Interfaces are internal to `@duraxis/core`. Their names, signatures and organization are not public extension contracts. Do not export them from public package entry points or accept arbitrary third-party implementations in public configuration.

### Record storage

The record strategy owns the representation-specific parts of record encoding, full decoding, format detection, reference inspection and selective decoding.

The initial adapter must preserve the current normalized record and staged transaction representations. In particular, it must not change the existing commit preparation path solely to introduce a hypothetical binary-friendly object model.

```typescript
interface RecordStorageStrategy {
  planWrite(bytes: Uint8Array, document: boolean): RecordWritePlan;
  planRead(reference: string, documentLimit: number, storageLimit: number): RecordReadPlan;
  decode(bytes: Uint8Array, maxBytes?: number): DocumentRecord;
  verifyReference(reference: string, bytes: Uint8Array): void;
}
```

Write plans preserve record-versus-metadata classification, encoding reservations, retry cache identity and reference creation. Read plans carry full-read bounds and an optional projection plan. Projection metadata and field decoding remain strategy-owned; execution consumes absolute authenticated ranges without interpreting a physical directory. A read plan is resolved once and reused for full and selective materialization.

Selective materialization should use a narrow representation-specific projection contract. Directory decoding, offset interpretation and field payload decoding belong behind that boundary. Shared execution retains cost comparison, range scheduling, coalescing, cancellation, metrics and resource accounting, except where an existing operation is intrinsically format-specific.

CPSE must preserve:

- The default JSON writer and optional segmented writer.
- Detection and decoding of existing JSON and segmented records regardless of configured writer format.
- `DXREC002`, the existing directory layout, field ordering, digests and reference grammar.
- Logical document limits, missing/null semantics, normalization and corruption rejection.
- Current fallback behavior when selective reads are unavailable or uneconomical.
- Existing `convertRecords()` behavior and continuation semantics.

### Index storage

Separate the persisted page codec from B+Tree algorithms and physical page limits.

```typescript
interface IndexPageCodec {
  encode(node: BPlusTreeNode): Uint8Array;
  decode(bytes: Uint8Array): BPlusTreeNode;
  measure(node: BPlusTreeNode): number;
}

interface IndexPagePolicy {
  readonly maxKeys: number;
  readonly maxNodeBytes: number;
}

interface IndexStorageStrategy {
  readonly pages: IndexPageCodec;
  resolvePagePolicy(options?: BPlusTreeOptions): IndexPagePolicy;
}
```

The current B+Tree logical node model, scalar ordering, composite-key encoding and range semantics remain unchanged. Do not convert in-memory node keys to byte arrays, change index values or introduce a new node abstraction as part of this extraction.

The CPSE page codec delegates to the existing stable codec. Its `measure()` returns the same size as the current `nodeSize()` implementation for a valid node and preserves existing validation and size-limit behavior. A future allocation-free measurement implementation is not required.

The current default page policy remains 32 maximum keys and 64 KiB maximum node bytes, with existing explicit overrides and codec hard limits preserved. The codec/read limit and configurable page-size upper bound remain 1 MiB; the 64 KiB default must never be used as that hard limit. These are current defaults, not new universal strategy invariants. Batch trees must inherit the same resolved codec and policy as their parent tree.

Node stores retain reference validation, whole-page digest verification, conditional writes and resource-aware access. Caches, staged nodes, sizing, split and merge decisions must use the same representation contract; no path may assume JSON by bypassing that contract.

### Metadata storage

Metadata codecs should be separated by persisted family, not replaced by a generic arbitrary-object serializer.

```typescript
interface MetadataCodec<T, Context> {
  encode(value: T, context: Context): Uint8Array;
  decode(bytes: Uint8Array, context: Context): T;
}
```

The strategy composes narrow codecs for the applicable Core-owned families. Extract adapters where the existing implementation has a physical representation dependency; retain shared semantic validation and orchestration.

Audit the atomic control head, data manifest and embedded catalog, commit records, lock and lease records, outcome evidence, statistics catalog and other Core-owned persisted values. Schema snapshots and migration history must also be reviewed at their actual package boundaries. Do not introduce circular package dependencies to bring them into Core.

Existing contextual validation, canonicalization, checksums, version checks and binding to namespace or transaction identity must be preserved. The strategy does not decide when or how a control head is published, when locks expire or how commit outcomes are reconciled.

Driver-owned envelopes, ownership records, disk journals and recovery guards remain the responsibility of their drivers. Cursor encryption and public interchange formats are separate contracts, not targets of this storage refactoring.

### Physical references

Separate representation-specific reference creation and inspection from shared namespace and integrity enforcement.

The existing `StorageKeyManager` and node-store reference grammar are the compatibility baseline. CPSE retains the same physical paths, UUIDs, hash encodings and extended segmented reference components.

Reference handling must continue to reject foreign namespaces, invalid identities and malformed references. Digests must remain bound to the actual persisted bytes. A codec or strategy must not be able to bypass validation, reinterpret a foreign key or authorize deletion merely by recognizing a reference.

Where shared validation is retained outside the strategy, keep a single authoritative implementation rather than duplicating regular expressions and security checks in multiple adapters.

## Strategy selection and lifetime

Resolve CPSE once for each database runtime through the typed factory in `physical/composition/physical-storage-factory.ts`, using existing `DuraxisDatabaseOptions` fields. Concrete composition lives in `physical/strategies/classic/classic-engine.ts`. Pass its immutable context or narrow components explicitly to consumers. CPSE captures `recordFormat` at creation; generic write plans and commit coordination do not select formats.

```typescript
// Illustrative internal composition; not a public configuration option.
const context = createPhysicalStorage(existingOptions);
```

The existing `DuraxisDatabaseOptions.recordFormat` remains the writer-format selection within CPSE. Its accepted values, default and validation do not change. It is not a physical engine selector.

Do not expose a `physicalStorage.strategy` option in this change. A registry with multiple selectable strategies is unnecessary while only CPSE exists. Do not implement a fallback that silently substitutes CPSE for an unsupported future strategy.

The resolved strategy must remain stable for the lifetime of the database runtime. Its use must be propagated into transaction-scoped and resource-scoped stores without replacing those stores with an unbounded global driver.

No mutable process-global codec registry is permitted. Independent database instances must not change each other's physical behavior.

### Persistence compatibility

Existing databases continue to use their current stable identities. CPSE selection introduces no new persisted marker and does not change the stable manifest or control-head structure.

Old supported databases must open without a conversion step. New databases created after the refactoring must remain readable by a compatible pre-refactoring runtime using the same configuration and persistence features.

This requirement does not expand the existing compatibility contract for segmented records, beta formats, runtime downgrade, cursors or ownership transitions. Existing unsupported configurations remain unsupported.

A future strategy with incompatible persisted representations must establish its own explicit admission and migration protocol. This is a future design requirement, not a deliverable of the CPSE extraction.

## Integration points

The following files and paths are starting points for the implementation audit, not an exhaustive dependency inventory.

| Existing component                                        | Required extraction or audit                                                                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `database/duraxis-database.ts`                            | Resolve CPSE and propagate it to normal, transactional and administrative contexts                                                   |
| `commit/commit-coordinator.ts`                            | Delegate physical record encoding and reference metadata while preserving preparation, retry caching and CAS publication             |
| `catalog/collection-schema-model.ts`                      | Separate physical decoding from schema validation without changing normalized values                                                 |
| `physical/strategies/classic/records/segmented-record.ts` | Retain existing representation behind the CPSE record adapter                                                                        |
| `query/context/record-materializer.ts`                    | Delegate format-specific directory and payload operations; preserve adaptive read decisions                                          |
| `query/context/query-context.ts`                          | Propagate the resolved strategy to query stores, caches and materialization                                                          |
| `physical/strategies/classic/indexes/page-codec.ts`       | Adapt the existing page codec and size measurement                                                                                   |
| `indexes/bptree/bptree-node-store.ts`                     | Use the resolved page codec for read/write while preserving integrity checks                                                         |
| `indexes/bptree/bptree-batch-store.ts`                    | Remove assumptions that page encoding can be parsed directly as JSON; preserve staging semantics                                     |
| `indexes/bptree/bptree.ts`                                | Use injected page measurement and existing policy for tree construction, batch operations, splits and merges                         |
| `security/storage-key-manager.ts`                         | Isolate format-specific reference rules without weakening security validation                                                        |
| CPSE manifest and commit record codecs                    | Route existing metadata representations through narrow codec boundaries                                                              |
| `concurrency/` and `recovery/`                            | Audit lock, lease, outcome and recovery stores, including their internal B+Trees                                                     |
| `gc/reachability-scanner.ts` and GC entry points          | Use the same page/reference interpretation and preserve current deletion restrictions                                                |
| Statistics, migrations, verification and CLI paths        | Audit persisted representations and ensure the resolved strategy is propagated or the proper package-local contract remains in place |

Audit all direct imports and call sites of existing codecs and all constructors of B+Tree stores, including internal trees used for coordination metadata. Searching for JSON calls alone is insufficient: JSON may legitimately remain in schema signatures, logical values, transport, tooling and other non-physical concerns.

## Source organization

Public API helpers preserve their existing behavior through minimal boundary normalization. Runtime paths receive an explicit immutable context; shared schema and metadata models remain in domain modules.

```text
packages/core/src/physical/
  contracts/                 # Explicit signatures and domain types only
  strategies/classic/
    records/                 # JSON, segmented records, write and projection plans
    indexes/                 # JSON page codec and staging clone
    metadata/                # Existing family-specific envelopes
    references/              # Classic key grammar, digests and validation
    policies/                # Existing key/page limits and defaults
  composition/               # Typed factory using existing database option fields
  public-boundary.ts         # Standalone public constructor normalization
```

The database and offline-verification roots create namespace contexts. `StorageKeyManager` is a historical compatibility adapter, not the runtime composition root. Internal index propagation requires explicit injection; CPSE defaults exist only at public boundaries. Automated architecture and instrumented-strategy tests enforce these boundaries.

`catalog/collection-schema-model.ts`, `commit/metadata-models.ts` and B+Tree node models contain shared domain contracts. Public exports remain compatible. Shared schema utilities do not import the public decoder or composition code.

Dependency direction must remain acyclic: shared domain types and narrow contracts are consumed by the logical engine and implementations; concrete strategy construction occurs at the composition root. Shared domain modules must not import a concrete CPSE implementation to resolve their own dependencies.

Standalone public constructors normalize their existing key-manager inputs at `physical/public-boundary.ts`; public trees with custom node IO retain their existing defaults. Internal calls always supply the selected context or index strategy. There is no symbol-based discovery or compatibility directory. Missing internal dependencies fail instead of selecting CPSE. Internal codec forwarding modules are removed; tests import the actual codec or use test-only fixture setup.

## Implementation sequence

Deliver incremental, reviewable changes. Every intermediate state must compile and preserve the existing supported behavior.

| Phase | Work                                                                                      | Exit condition                                                                       |
| ----- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| P0    | Document boundaries and inventory codec dependencies, constructors and persisted families | Scope and compatibility baseline identified                                          |
| P1    | Capture pre-refactoring golden fixtures and cross-version compatibility tests             | Baseline fixtures generated by the original implementation, not the refactor         |
| P2    | Introduce narrow contracts and CPSE composition root                                      | One concrete strategy; no new public configuration                                   |
| P3    | Extract record representation and selective materialization                               | JSON and segmented records retain existing bytes and query behavior                  |
| P4    | Extract page codec, measurement and page policy                                           | Every B+Tree path uses the appropriate injected components; tree semantics unchanged |
| P5    | Extract reference and applicable metadata codecs                                          | Existing identities, checksums and namespace constraints preserved                   |
| P6    | Propagate through recovery, concurrency, verification, GC and migration paths             | No representation-specific bypasses in affected shared paths                         |
| P7    | Complete compatibility, failure and performance qualification                             | Acceptance criteria satisfied and documented                                         |

Do not combine the extraction with unrelated algorithm changes, physical layout improvements, public API redesign or a package-wide file relocation.

## Compatibility and conformance tests

### Golden fixtures

Generate fixtures from a pinned pre-refactoring commit or released runtime. Keep provenance (commit, package version and configuration) alongside each fixture.

Cover JSON records, segmented records and their extended references, leaf and internal B+Tree pages, manifests, control heads, commits and affected lock, lease, outcome and statistics representations.

Assert exact byte equality for deterministic inputs. Where UUIDs, nonces, clocks or other inputs vary, control them in test fixtures where practical or verify the unchanged representation and integrity invariants. Do not assert equality of independent random outputs.

Validate both encoding and decoding. A round trip produced entirely by the refactored runtime is insufficient evidence of compatibility.

### Cross-version databases

Use databases created by the pinned baseline on Disk and an S3 test backend, plus Memory for logical and codec conformance. Test old-to-new and new-to-old access within the existing supported compatibility matrix. Coordinate runtime shutdown and ownership according to the documented operating model; do not use simultaneous writers as an implicit compatibility test.

Include JSON-only and mixed JSON/segmented datasets, schema migrations, indexes, transactional updates, recovery and verification. Demonstrate that opening an existing database does not trigger new format writes, migration or rebuilding beyond pre-existing normal admission and recovery behavior.

### Shared behavior

A reusable internal conformance suite should exercise the strategy through the real database paths, rather than verifying only isolated codec methods.

| Area                      | Required coverage                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Records                   | Full reads, selective reads, null/missing values, nested JSON, malformed bytes and limit violations                                |
| Indexes                   | Point lookups, ordered and reverse scans, composite bounds, unique constraints, splits, merges, batch staging and page limits      |
| Transactions              | Atomic publication, rollback, conflict retries, prepared-object reuse and ambiguous commit reconciliation                          |
| Metadata                  | Checksums, strict shape/version validation, stale/foreign references and corruption rejection                                      |
| Recovery                  | Supported restart and recovery paths, lock/lease handling and outcome evidence                                                     |
| Resources                 | Bounded reads, allocation and traversal limits, cancellation and cleanup                                                           |
| Administrative operations | Schema migration, `convertRecords()`, verification, GC dry-run and existing destructive GC restrictions                            |
| Configuration             | Existing defaults, explicit JSON/segmented settings, multiple independent database instances and existing invalid-option rejection |

Use a contract test harness with CPSE as its only registered implementation. Future implementations can reuse the behavioral suite without requiring identical physical bytes across different strategies.

### Performance qualification

Run comparable before/after workloads using the same runtime, configuration, data, driver and test conditions. Include serialization, page sizing, point queries, range scans, batch mutations and selective materialization.

Track latency distributions, throughput, allocations or working-memory usage, logical storage requests, measured physical bytes and retries where the instrumentation supports them. The extraction is not a performance feature: investigate material regressions before merging. Document benchmark methodology and any noise threshold before interpreting results. Do not present simulated or logical I/O as real S3 billing evidence.

Use the existing driver integration suites and clearly report any skipped or unavailable infrastructure checks. This ADR does not change the project's existing release qualification policy.

## Acceptance criteria

The refactoring is complete when:

- [ ] CPSE is the only implemented and default physical strategy.
- [ ] No public API, configuration defaults, format versions or storage identities have changed.
- [ ] Existing JSON and segmented records remain readable and writable with their existing semantics.
- [ ] Deterministic physical fixtures match the pre-refactoring baseline.
- [ ] Supported cross-version reopen/read/write scenarios pass without a physical migration.
- [ ] All B+Tree construction and staging paths use the same resolved representation and existing page policy.
- [ ] Format-specific record, page and reference handling is isolated behind narrow internal contracts.
- [ ] Applicable metadata representations are routed through the intended codec boundaries, with documented ownership of package-local formats.
- [ ] Shared transaction, recovery, integrity and resource guarantees remain intact.
- [ ] Existing GC behavior and unsupported S3 destructive reclamation restrictions remain intact.
- [ ] No new automatic rewrites, format markers, physical tuning or maintenance operations are introduced.
- [ ] Existing tests, new conformance tests, build, type checking and linting pass, with infrastructure-specific skips explicitly reported.
- [ ] Comparative benchmarks show no unexplained material regression.
- [ ] No public strategy plugin API, unimplemented APSE selection or speculative future implementation is shipped.

## Consequences and future extension

The logical engine gains a stable internal boundary around physical representation without changing its existing persistence contract. There is additional composition and dependency propagation to maintain, so the abstraction should remain narrow and evidence-driven.

Future physical strategies may introduce their own record, page, reference and metadata codecs and physical policies. They must reuse shared logical semantics, storage contracts and conformance tests rather than fork the database engine. A future APSE design may extend the internal contracts when concrete implementation needs justify doing so.

Changing a default strategy, introducing incompatible formats or retiring CPSE requires a separate architecture decision, format admission design, migration plan, compatibility qualification and release review. It is not authorized by this refactoring. The eventual ability to remove CPSE must not be achieved by weakening its current compatibility guarantees.

## Related documentation

- [Stable persistence formats](physical-formats.md)
- [Storage contract](storage-contract.md)
- [Bounded execution](bounded-execution.md)
- [Garbage collection](garbage-collection.md)
- [Leases and fencing](leases-fencing.md)
- [Compatibility](../reference/compatibility.md)
- [Stability and General Availability](../reference/stability.md)
- [Release policy](../contributing/release-policy.md)
