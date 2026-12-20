<p align="center">
  <img src="../../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Adaptive Physical Storage Engine

APSE is an explicitly selected, experimental runtime. CPSE remains the default;
its persisted formats and existing APIs remain supported. APSE formats remain
experimental. No existing namespace is converted automatically.

## Milestone checklist

- [x] M1: bounded native DBM/DBF/DBP codecs, compact/grouped/selective authentication, strict decoding and codec benchmarks.
- [x] M2: namespace-bound binary Core metadata, references and immutable layout storage.
- [x] M3: integrated transactional catalog, direct normalized binary writes, historical layout reads, projections, sequences, foreign keys, indexes, recovery, integrity/GC traversal, authoritative admission and factory selection. Differential database operations and Memory/Disk/S3 test-transport integration pass.
- [x] M4 implementation: immutable per-root page policies and independent index overrides; bounded deterministic PDO ranking; persisted physical observations; manual CoW index rebuilds and bounded record-policy conversion. Restart, historical snapshot, policy override, failed rebuild, cooldown and statistics invalidation tests pass. Cost calibration and broader workload qualification remain M6 work.
- [x] M5 implementation for supported sources: resumable isolated CPSE/APSE and APSE/APSE migration, schema/index reconstruction, sequences, receipt remapping, two-way row verification and explicit cutover. CPSE → APSE → CPSE round trips, schema evolution, failed publication, interruption and Disk CLI process resumption pass. Restrictions below are enforced.
- [ ] M6 production qualification: runtime hot paths, projection group authentication and B+Tree policy/capacity handling were improved and measured. The complete requested fault/concurrency/performance matrix, repeated scale benchmarks and production calibration are not complete. APSE remains experimental pending the gates in the [qualification report](qualification.md).

Previous M1–M5 evidence recorded 1,196 tests passed and 56 skipped. In the M6
session, builds/type checks, 1,204 serial tests (49 skipped), the 231-export CPSE
API comparison, CPSE cross-version checks, published-runtime admission,
documentation validation and nine packed-package consumer checks passed. New
isolated Memory benchmark artifacts at 64, 1K and 10K rows produced identical
logical states across six modes. The 100K/1M scale runs and full release matrix
remain open; APSE remains experimental. See the [qualification report](qualification.md)
and [machine-readable evidence](qualification-results.json).

## Runtime and transaction decisions

The existing logical engine owns transactions, locks, CAS, recovery, B+Trees,
queries and resource governance. `adaptive-engine.ts` composes only physical
strategies. Its authoritative `namespace/manifest` contains authenticated DBH1
engine identity/version. Conditional initialization reconciles uncertain outcomes
against the exact proposed revision; incompatible or unresolved admission prevents
integrated writes. Published Core 1.1.2 rejects APSE heads before writing.

New namespaces also receive an immutable, codec-independent `composition`
marker before the manifest. It binds `adaptive-v1` to the codec's persisted
`formatIdentity` and is checked before codec-specific metadata decoding. Matching
normal opens resume marker-only initialization. Existing markerless APSE Binary
V1 manifests remain supported; other markerless experimental compositions are
rejected. Offline verification is read-only: marker-only namespaces are not
initialized, and a manifest that disappears or changes during verification
causes a conflict instead of a write.

The embedded manifest publishes the logical schema, immutable layout references,
collection lineage, index roots/policies and maintenance timestamps together.
Only changed schemas/policies prepare layouts. Every record reference binds its
historical DBM digest and authentication policy. Record reads never select the
latest layout implicitly. Collection recreation gets a new transactional lineage,
preventing stale transactions from rebasing across recreation. DBM objects can be
shared by content without sharing collection lineage.

Native write preparation accepts normalized documents. Pending-write buffers keep
internal immutable layout bindings without changing public `PendingWrite`.
Generated values, sequences, index preparation, mutations and foreign-key actions
share the existing transaction paths. CPSE retains its original encoding branch.
APSE sequences, heads, commits, ownership, outcomes, statistics, receipts and
migration progress use binary codecs; raw user KV/metadata bytes remain opaque.

Full reads verify complete objects. Grouped/selective materialization authenticates
metadata and requested groups/ranges, resolves null inline, preserves missing fields
and avoids zero-length requests. The shared materializer sorts, deduplicates and
coalesces ranges and can choose a complete read economically. Additional-field
layouts currently choose complete reads. Layout, directory, workload and decision
caches are bounded and resource-accounted. Snapshot/history/GC traversal retains
current layouts and layouts referenced by historical records.

## Physical policies and optimizer

Each APSE node reference carries an immutable page policy version, a configured
hard byte maximum and independent leaf/internal fill targets; roots and children
must agree. Primary, secondary and coordination trees share the B+Tree algorithms.
Actual encoded bytes and entry limits control page formation. Staged references
have their final encoded size. Codec capacity failures use a typed split signal.
Changing runtime configuration never changes the policy of an existing root.

The PDO reuses CBO objectives and storage profiles without choosing the engine.
It evaluates bounded page candidates using byte-derived capacities/fanout, height,
point/range/write observations, CPU/memory estimates and request/transfer costs.
Statistics have bounded sampling windows and bind to layouts, lineage and policies.
Insufficient evidence selects the configured conservative policy. Index changes
require confidence, minimum samples, 15% hysteresis, a 60-second cooldown, a
workload horizon and maintenance budgets. Automatic background maintenance is off.
Configured read/write/transfer prices produce estimates; abstract cost is never
reported as currency. Diagnostics are available in `getMetrics().physical`.

Explicit record conversion measures candidate binary sizes and authenticated ranges
for compact/grouped/selective policies on the captured batch. An administrator
supplies the expected read horizon and can override projected fields. Otherwise,
qualified bounded observations supply the weighted field combinations. Insufficient
evidence retains the current layout. Conversion requires an
amortized benefit and hysteresis; new layout changes obey the persisted cooldown.
Further batches can continue the selected layout using the returned primary-key
cursor. Old records remain readable. The horizon is an explicit forecast, not a
claim to know future workload. Learned field-combination selection is tested;
automatic background conversion remains disabled. Page cache hits, physical read
requests/bytes and actual key/value sizes feed bounded observations. Materialization
costs distinguish metadata, authenticated group bytes, decoded bytes and hash setup.

## Operations and restrictions

See [configuration and operations](operations.md), [formats](formats.md) and
[qualification](qualification.md).

- APSE is opt-in; contradictory `recordFormat` is rejected. Unknown formats/engines fail closed.
- Migration requires verified exclusive driver ownership, quiescent runtimes, distinct namespaces and an initially empty destination. Memory and Disk support this path. S3 migration is rejected because the driver does not prove exclusive ownership; no distributed write-exclusion protocol is supplied.
- Bounded migration orders foreign-key parents before children. Cyclic/self-referential catalogs are imported as one atomic unit if the entire dataset fits the requested batch. Undersized budgets reject before schema/data publication; larger cycles cannot be incrementally imported while preserving every FK constraint.
- Source generation must remain fixed between batches. Outside destination writes invalidate resumption. The API does not freeze a source across process restarts; source maintenance is an operator responsibility between invocations.
- Cutover is a verified receipt. Applications must explicitly change their connection; there is no automatic routing change. The original namespace is preserved. Divergent writes invalidate any assumption of lossless rollback.
- Only live idempotency receipts transfer; they point to a committed destination migration transaction. Locks, leases, fencing, historical outcomes and ownership do not transfer. Logical sequence high-water marks do transfer. Query statistics are rebuilt.
- APSE → APSE reconstructs layouts/policies supported by this runtime. Unsupported future format versions are rejected; no speculative historical readers exist.
- Binary bounds are 16 MiB, 65,536 values, 64 nesting levels and 4,096 historical field IDs per layout. Normal resource limits still apply. Historical layout count is not capped at 1,024.
- DBM/DBF/DBP v1 bytes are unchanged by M6. Sparse-field omission, integer specialization and page-key prefix compression need a separately versioned format and migration evidence; the current measured sparse APSE record (74 bytes) is larger than CPSE JSON (43 bytes), so no v1 reinterpretation is justified.
- Real S3, distributed migration exclusion, larger-than-budget cycles, CPU/authentication calibration and exhaustive failure qualification remain open. APSE is not production-qualified.

## Codec boundary work

The shared byte-oriented codec contract is defined in
`packages/core/src/physical/contracts/physical-codec.ts`. It separates record, page,
metadata, reference and optional layout serialization interfaces, and distinguishes
complete-record field projection from selective storage-range reads and their
authentication requirements. A codec class constructor type is available for
composition-root selection.

The composition factory accepts a codec constructor, constructs one instance and
passes it into either engine. `JSONCodec`, `SegmentedCodec` and `BinaryCodec` live
under `physical/codecs/`; codec implementations depend on shared contracts and
format helpers, not concrete engines. Record preparation/decoding, page
serialization, metadata encoding and reference serialization use the injected
codec. APSE's layout store receives its `LayoutCodec` when available.

The materializer uses the read plan and capabilities for the selected stored
representation, then checks the storage driver's authenticated-range support.
Segmented directory and field decoding is in the Segmented codec. Binary's
layout-backed records use authenticated projections only when their stored layout
contains authenticated groups; compact Binary records and ordinary JSON records
use complete reads. The parameterized conformance suites exercise
create, insert, query, update, rollback, integrity verification and reopen for
CPSE/APSE with JSON, Segmented, Binary and a distinguishable custom codec on
Memory, Disk and the S3 SDK test transport (24 engine/codec/driver combinations).
The S3 results use a fake SDK transport and are not live AWS performance or
operational qualification.

Applications select built-ins with `physicalCodec: "json" | "segmented" |
"binary"`, or pass a `PhysicalCodec` class directly. CPSE defaults to JSON and
APSE defaults to Binary. Existing CPSE `recordFormat` configuration remains
supported and is mutually exclusive with `physicalCodec`. Persisted
`formatIdentity` binds new compositions to compatible readers; old APSE Binary
V1 manifests without the optional identity remain admitted by BinaryCodec.

The APSE reference adapter now owns namespace prefixes, storage-key construction
and reference lifecycle. Object, commit and index-node descriptor payloads,
including persisted page policy, are encoded and validated by the injected
`ReferenceCodec`. The Binary implementation keeps the existing v1 reference
payload bytes. Binary record header validation is also delegated to its codec;
DBM1, DBF1 and DBP1 remain unchanged.
