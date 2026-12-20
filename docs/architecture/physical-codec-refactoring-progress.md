<p align="center">
  <img src="../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# Physical codec refactoring progress

This tracker records executable completion evidence. A task becomes `VALIDATED`
only after its acceptance criteria and listed checks pass on the current tree.

| Milestone / task                                                               | Status    | Relevant files                                                                                                                                      | Acceptance criteria                                                                                                                                                                                                             | Validation                                                                                                                                                                                                                                           | Remaining dependencies |
| ------------------------------------------------------------------------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| M1.1 Define family-specific metadata semantic types and explicit context       | VALIDATED | `packages/core/src/physical/contracts/physical-codec.ts`, `packages/core/src/commit/metadata-models.ts`, JSON/Binary metadata codecs and strategies | Each family has a typed input/output; APSE namespace envelopes are explicit context; no untyped metadata dispatcher remains                                                                                                     | All 11 metadata operations are strongly typed; CPSE/APSE pass global or namespace context explicitly                                                                                                                                                 | M1.2                   |
| M1.2.1 Outcome semantic operation and explicit namespace context               | VALIDATED | `physical/contracts/physical-codec.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, codec tests                                         | Typed `{id,status}` in both scopes; legacy bytes retained; wrong IDs/namespaces rejected                                                                                                                                        | typecheck; metadata delegation, APSE metadata/reliability suites                                                                                                                                                                                     | M1.2.2                 |
| M1.2.2 Commit semantic operation and explicit namespace context                | VALIDATED | `physical/contracts/physical-codec.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, codec tests                                         | Typed CommitRecord in both scopes; CPSE/APSE persisted representations preserved                                                                                                                                                | typecheck; metadata delegation, APSE metadata/reliability suites                                                                                                                                                                                     | M1.2.3                 |
| M1.2.3 Sequences semantic operation and explicit namespace context             | VALIDATED | JSON/Binary metadata codecs, classic/adaptive metadata, metadata tests                                                                              | Typed nonnegative sequence map in both scopes; corrupt counters and foreign namespaces reject                                                                                                                                   | typecheck; metadata delegation, APSE metadata/reliability suites                                                                                                                                                                                     | M1.2.4                 |
| M1.2.4 Idempotency semantic operation and explicit namespace context           | VALIDATED | JSON/Binary metadata codecs, classic/adaptive metadata, metadata tests                                                                              | Typed ledger in both scopes; invalid identities/expiry and foreign namespaces reject                                                                                                                                            | typecheck; metadata delegation, APSE metadata/reliability suites                                                                                                                                                                                     | M1.2.5                 |
| M1.2.5 Ownership lock semantic operation                                       | VALIDATED | `physical/contracts/physical-codec.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, metadata tests                                      | Typed lock contract; global and namespace bytes retained; invalid and foreign values reject                                                                                                                                     | typecheck; metadata delegation, APSE metadata/reliability suites (31 tests)                                                                                                                                                                          | M1.2.6                 |
| M1.2.6 Ownership lease semantic operation                                      | VALIDATED | `physical/contracts/physical-codec.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, metadata tests                                      | Typed lease contract; global DBE1 and namespace bytes retained; invalid and foreign values reject                                                                                                                               | `pnpm typecheck:only`; metadata delegation, APSE metadata/reliability suites (34 tests)                                                                                                                                                              | M1.2.7                 |
| M1.2.7 Physical migration progress semantic operation                          | VALIDATED | `commit/metadata-models.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, database, metadata tests                                       | Typed progress value; global envelope and namespace envelope bytes retained                                                                                                                                                     | `pnpm typecheck:only`; metadata delegation, APSE metadata/reliability suites (37 tests); typed/legacy byte comparison                                                                                                                                | M1.2.8                 |
| M1.2.8 Index policy semantic operation                                         | VALIDATED | JSON/Binary metadata codecs, adaptive metadata, metadata tests                                                                                      | Typed persisted policy tuple; namespace binding and existing bytes retained                                                                                                                                                     | `pnpm typecheck:only`; metadata delegation, APSE metadata/reliability suites (40 tests)                                                                                                                                                              | M1.2.9                 |
| M1.2.9 Statistics semantic operation                                           | VALIDATED | `query/statistics/statistics.types.ts`, shared codec statistics representation, JSON/Binary metadata, both metadata strategies                      | Typed entries and APSE observations; global and namespaced envelopes retain their persisted forms                                                                                                                               | `pnpm typecheck:only`; metadata delegation, APSE metadata/reliability, CPSE strategy suites (56 tests)                                                                                                                                               | M1.2.10                |
| M1.2.10 Manifest semantic operation                                            | VALIDATED | shared manifest representation, JSON/Binary metadata codecs, classic metadata, metadata tests                                                       | Typed Manifest codec operation; classic decoding consumes codec-produced semantic Manifest                                                                                                                                      | `pnpm typecheck:only`; metadata delegation, APSE metadata/reliability, CPSE strategy suites (59 tests)                                                                                                                                               | M1.2.11                |
| M1.2.11 Control head semantic operation                                        | VALIDATED | `commit/metadata-models.ts`, JSON/Binary metadata codecs, classic/adaptive metadata, metadata tests                                                 | Typed control head operation preserves global and namespaced representations                                                                                                                                                    | `pnpm typecheck:only`; metadata, APSE, physical strategy and control head suites (64 tests)                                                                                                                                                          | M1.3                   |
| M1.3 Remove legacy untyped metadata dispatch and envelope inference            | VALIDATED | JSON/Binary metadata codecs, metadata strategies and test codecs                                                                                    | No unknown encode/decode dispatcher; callers use typed family operations; explicit contexts replace envelope inference                                                                                                          | `pnpm typecheck:only`; targeted search; six metadata/physical/control-head/codec suites (86 tests)                                                                                                                                                   | M2.2                   |
| M2.1 Preserve physical manifest fields through all codecs and reconstruction   | VALIDATED | `physical/codecs/{json,binary}`, classic/adaptive metadata                                                                                          | Layout, lineage, maintenance and codec identity survive encode/decode; legacy absent fields retain bytes                                                                                                                        | typecheck; metadata suite (6 passed), including JSON/Segmented/Binary round-trips                                                                                                                                                                    | M2.2                   |
| M2.2 Audit snapshot, transaction, commit, recovery and rebase paths            | VALIDATED | `commit/metadata-models.ts`, `commit/commit-coordinator.ts`, `transactions/transaction.ts`, recovery                                                | Physical metadata survives snapshot cloning, commit candidate construction, checkpoint copying, recovery and rebase checks                                                                                                      | `pnpm typecheck:only`; snapshot/rebase regression for CPSE and APSE Binary (2 passed); 10 targeted suites (106 passed)                                                                                                                               | M2.1                   |
| M2.3.1 Initial transactional layout publication                                | VALIDATED | classic/adaptive engines, shared layout store, layout lifecycle regression                                                                          | Both engines publish a layout binding and lineage in the same manifest generation as collection creation                                                                                                                        | `physical-layout-lifecycle.spec.ts` CPSE/APSE Binary (2 passed)                                                                                                                                                                                      | M2.2                   |
| M2.3.2 Reuse of unchanged layout bindings                                      | VALIDATED | classic/adaptive `prepareLayouts`, layout lifecycle regression                                                                                      | Record-only commits retain the existing layout binding and lineage                                                                                                                                                              | CPSE/APSE Binary lifecycle regression (2 passed)                                                                                                                                                                                                     | M2.3.1                 |
| M2.3.3 Previous layout resolution and schema evolution                         | VALIDATED | shared layout store, classic/adaptive record storage, layout lifecycle regression                                                                   | Evolved schemas bind a new layout while persisted records resolve their previous layout                                                                                                                                         | CPSE/APSE Binary lifecycle and APSE integration suites                                                                                                                                                                                               | M2.3.1                 |
| M2.3.4 Historical field identities and record decoding                         | VALIDATED | Binary layout codec, classic/adaptive record storage, layout lifecycle regression                                                                   | Records written under an earlier schema remain readable after schema evolution                                                                                                                                                  | CPSE/APSE Binary lifecycle and APSE snapshot/layout tests                                                                                                                                                                                            | M2.3.3                 |
| M2.3.5 Collection recreation and lineage                                       | VALIDATED | classic/adaptive layout publication, transaction lifecycle                                                                                          | Recreated collections publish a new lineage and reject stale snapshots                                                                                                                                                          | CPSE/APSE Binary lifecycle regression and APSE integration suite                                                                                                                                                                                     | M2.3.1                 |
| M2.3.6 Database reopening                                                      | VALIDATED | classic/adaptive metadata and layout resolution                                                                                                     | Current and historical records remain readable after reopening                                                                                                                                                                  | CPSE/APSE Binary lifecycle regression (2 passed)                                                                                                                                                                                                     | M2.3.3                 |
| M2.3.7 Transaction rollback                                                    | VALIDATED | transaction publication and layout stores                                                                                                           | Failed schema transactions do not publish layout or lineage bindings                                                                                                                                                            | CPSE/APSE Binary lifecycle regression (2 passed)                                                                                                                                                                                                     | M2.3.1                 |
| M2.3.8 Recovery                                                                | VALIDATED | offline recovery and both engine metadata strategies                                                                                                | Recovery validates persisted layouts and keeps committed schema state readable                                                                                                                                                  | CPSE/APSE Binary lifecycle regression plus APSE reliability suite                                                                                                                                                                                    | M2.3.6                 |
| M2.3.9 Historical layout reachability                                          | VALIDATED | GC reachability scanner and classic/adaptive references                                                                                             | Layouts referenced by current records remain protected during collection                                                                                                                                                        | CPSE/APSE Binary lifecycle regression (2 passed)                                                                                                                                                                                                     | M2.3.4                 |
| M2.3.10 Garbage collection                                                     | VALIDATED | `gc/garbage-collector.ts`, classic/adaptive reference strategies                                                                                    | Reachable layouts survive GC; unreferenced historical layouts are reclaimed                                                                                                                                                     | CPSE/APSE Binary lifecycle regression (2 passed), including destructive Memory GC                                                                                                                                                                    | M2.3.9                 |
| M2.4 Final layout qualification                                                | VALIDATED | manifest serialization, snapshots, schema evolution, recovery, reachability                                                                         | All applicable physical metadata and historical layout behaviors pass on both engines                                                                                                                                           | `pnpm typecheck:only`; 10 targeted suites (106 passed); CPSE/APSE Binary layout lifecycle (2 passed)                                                                                                                                                 | M2.2, M2.3.1–M2.3.10   |
| Public codec API gate and packed consumer                                      | VALIDATED | `scripts/check-cpse-public-api.mjs`, `scripts/validate-packages.mjs`, `@duraxis/core/codecs`                                                        | Public extension contracts are explicit; custom consumer implements codec using public exports                                                                                                                                  | `pnpm build`; CPSE API compatibility check (231 declarations); `pnpm pack:check:built` (9 tarballs)                                                                                                                                                  | M3.1                   |
| M3.1 Extract shared prepared/finalized record lifecycle                        | VALIDATED | `physical/shared/records/record-lifecycle.ts`, classic/adaptive record storage                                                                      | Both engines use one preparation, descriptor binding/copy and finalized-byte selection path                                                                                                                                     | `pnpm typecheck:only`; focused codec combination, layout lifecycle and storage strategy suites (40 passed)                                                                                                                                           | M3.2                   |
| M3.2 Preserve authenticated descriptors across staging, copy and opaque writes | VALIDATED | `physical/shared/records/record-lifecycle.ts`, classic/adaptive record storage, codec-combination tests                                             | Prepared/persisted bytes and integrity survive copy, reference creation, verification and decode; opaque bytes bypass finalization                                                                                              | typecheck; codec combinations, layout lifecycle and storage strategy suites (40 passed)                                                                                                                                                              | M3.1                   |
| M3 residual representation and write identity fixes                            | VALIDATED | shared record lifecycle, classic/adaptive record storage and engine wiring                                                                          | Mixed layouts/self-describing records work; read bindings survive; cache keys and write plans bind persisted bytes/descriptors                                                                                                  | typecheck; focused combination/layout/storage suites (42 passed), including committed mixed-representation reopen                                                                                                                                    | M3.1, M3.2             |
| M4.1 Separate reference authentication, structural checks and decoding         | VALIDATED | record codecs/storage, primary index, materializer and read context                                                                                 | Reference verification does not decode; structural validation can return/reuse a document; decoding receives full context                                                                                                       | `pnpm typecheck:only`; codec combination, projection and layout lifecycle suites (34 passed); selective custom codec confirms structural validation without full decode                                                                              | M3                     |
| M4.2 Validate exactly three materialization paths and failure propagation      | VALIDATED | query materializer and codec tests                                                                                                                  | Full decode, selective full-byte decode, authenticated ranges; corruption never falls back                                                                                                                                      | `pnpm typecheck:only`; four focused suites (48 passed): full decode reused once, custom selective decode with complete context and no full decode, authenticated range reads for both engines, range corruption propagation                          | M4.1                   |
| M4 residual authenticated context and public validation contract               | VALIDATED | codec contracts/exports, factory validation, record lifecycle and primary/materializer consumers                                                    | Validation receives original authenticated reference and complete context; evidence is byte/context bound; validate is required                                                                                                 | `pnpm typecheck:only`; codec combinations, APSE projection and layout lifecycle suites; selective custom codec checks schema/reference/limits; malformed contract rejected before setup                                                              | M4.1–M4.2              |
| M5.1 Audit reservations against buffer lifetimes                               | VALIDATED | resource contracts, factory, record lifecycle, primary index, transaction, commit coordinator and materializer                                      | Pre-admission bounds cover preparation/finalization/verification/decode; staged bytes and write plans retain leases through ownership; read and Core copy buffers are separately admitted                                       | `pnpm typecheck:only`; six engine/codec prep-transfer cases; transaction replacement/commit/rollback cases; bounded custom codec rejected before encode; cancellation/storage-owner tests                                                            | M4 residual            |
| M5.2 Cover concurrency, rejection, cancellation and release                    | VALIDATED | `resource-governance.spec.ts`, `apse-projections.spec.ts`, resource manager, record lifecycle and transaction                                       | Distinct/shared backing buffers, validation/projection cache retention, failed admission, CAS retry and terminal paths release correctly                                                                                        | `pnpm typecheck:only`; focused resource, codec-combination and projection suites; bounded concurrent reads account one driver-owned buffer plus the explicit Core copy lease (12 MiB high water for three 4 MiB bounds)                              | M5.1                   |
| M5.3 Fix atomic resource transfer and persisted-write lifecycle                | VALIDATED | transaction staging, prepared writes, record lifecycle, classic/adaptive record adapters and resource regressions                                   | Failed admission leaves writes and old leases unchanged; temporary scopes cannot orphan retained writes; persisted records are not finalized twice; depth participates in validation-cache identity                             | `pnpm typecheck:only`; resource, foreign-key and codec-combination suites (68 passed), including caught rejected replacement, scoped referential writes, non-idempotent finalizer and depth mismatch                                                 | M5.1–M5.2              |
| M6.1 Enforce logical, persisted and working limits independently               | VALIDATED | shared record lifecycle, classic/adaptive record storage, built-in codecs, query context/materializer, transaction and secondary index decode paths | Persisted limits bound reads independently; logical and structural checks retain configured depth; codec size declarations are checked before admission                                                                         | `pnpm typecheck:only`; resource-governance, document-safety, codec-combination and size-limit suites passed                                                                                                                                          | M5                     |
| M6.2 Cover legacy segmented and custom framing overhead                        | VALIDATED | `record-size-limits.spec.ts`, codec and compatibility tests                                                                                         | Legacy and custom framing overhead is admitted only within persisted bounds; exact and excessive limits are exercised across all built-ins                                                                                      | `pnpm typecheck:only`; size-limit, physical-codec-combination and document-safety suites (56 passed), covering exact/plus-one bounds, legacy Segmented through JSON, custom framing, invalid declarations and all six engine/codec combinations      | M6.1                   |
| M7.1 Validate complete codec contracts and capability coherence                | VALIDATED | factory, `codec-runtime-validation.ts`, record lifecycle and codec tests                                                                            | Invalid constructors fail before writes; capability discriminants, bounds, descriptor integrity, layouts and authenticated range plans are checked at admission and invocation                                                  | `pnpm typecheck:only`; physical codec, size-limit and projection suites; missing methods, bad capabilities/bounds, invocation bounds, conflicting layouts, malformed references and range-plan conflict regressions                                  | M1, M3, M4             |
| M7.2 Validate custom layouts, mixed representation and finalization            | VALIDATED | custom codec tests and both engines                                                                                                                 | Custom codecs work without engine adapters or branches                                                                                                                                                                          | custom component codec exercises pages, references and metadata through transactions/reopen in CPSE and APSE; mixed self-describing/layout records, distinct finalization, selective decode and authenticated ranges; five focused suites (87 pass)  | M7.1                   |
| M7.3 Fix lookup, validation-result and post-reopen counter regressions         | VALIDATED | factory, codec runtime validation, record lifecycle, codec combination tests                                                                        | Prototype-backed members and encoded representations pass; both validation-result variants are checked; malformed results fail with cleanup; read counters are isolated per engine and advance after reopen                     | `pnpm typecheck:only`; `physical-codec-combinations.spec.ts` (35 passed)                                                                                                                                                                             | M7.1–M7.2              |
| M8.1 Audit codec-independent composition admission                             | VALIDATED | shared composition identity, classic/adaptive engines, offline recovery                                                                             | New compositions are identified before incompatible metadata decoding or writes; recovery applies the same gate                                                                                                                 | M7 codec suite; offline recovery mismatch regression; marker admission precedes manifest decoder; no mutation on rejection                                                                                                                           | M1, M2                 |
| M8.2 Preserve legacy identities, atomicity and concurrent admission            | VALIDATED | shared composition identity and admission/conformance tests                                                                                         | Supported legacy formats reopen; mismatch/corruption/incomplete initialization reject safely; matching and competing races publish one identity                                                                                 | `pnpm typecheck:only`; core codec/admission/offline-recovery and Disk/S3 test-transport conformance suites; legacy APSE markerless reopen, partial init retry, corruption, and matching/competing race regressions                                   | M8.1                   |
| M8.3 Keep offline identity inspection read-only and reuse validated snapshots  | VALIDATED | shared composition identity, offline recovery, snapshot acquisition, codec tests                                                                    | Marker-only offline verification changes no object; matching normal open resumes; snapshots reuse the validated manifest within read limits and operation ownership; offline verification detects snapshot races without writes | CPSE Memory reads: marked cold/warm 1 identity + 1 manifest GET; legacy old path 1 identity + 2 manifest GET, current path 1 + 1; exact/over read-limit cases for CPSE/APSE; missing/changed manifest race tests; cancellation; 3 suites (90 passed) | M8.1–M8.2              |
| M9.1 Remove obsolete adapters, unsafe assertions and hidden fallbacks          | VALIDATED | physical strategies, adaptive metadata, codec boundary regression                                                                                   | Only required historical adapters remain; engines have no concrete codec branches; contract delegation is guarded by static regression                                                                                          | classic reference fallback removed; statistics/head casts removed; historical schema/layout adapters retained; static boundary regression and targeted suites pass; full serial qualification passed                                                 | M1–M8                  |
| M10.1 Repair DBF1 and selective-decoding regression tests                      | VALIDATED | codec combination / APSE tests                                                                                                                      | Real namespace, nonempty records, persisted DBF1; selective decode avoids full decode                                                                                                                                           | DBF1 test derives object prefix from configured composition, asserts nonempty persisted records, validates each header, and decodes after reopen; APSE range projections instrument selective group and full decoder; 2 suites (49 passed)           | M4                     |
| M10.2 Validate metadata, layout and specialized custom codecs                  | VALIDATED | metadata, layout, codec combination and resource suites                                                                                             | Metadata families round-trip; layouts survive transactions/reopen; custom mixed/finalized/selective representations are instrumented through both engines                                                                       | Metadata family round-trips/delegation, CPSE/APSE Binary layout lifecycle, mixed representations and custom pages/references/metadata, committed finalized bytes and reopen reads; four suites (121 passed)                                          | M1–M8                  |
| M10.3 Validate 24 engine/codec/driver combinations                             | VALIDATED | Core Memory, Disk and S3 SDK test-transport conformance suites                                                                                      | 2 engines × JSON/Segmented/Binary/custom × Memory/Disk/S3 test transport execute and pass                                                                                                                                       | Verbose targeted Vitest run lists all 8 Memory, 8 Disk and 8 S3 transport cases; each creates, commits, reopens, queries and mutates; DBF1 object validation included; 24 passed plus two driver race tests (26 passed, 36 unrelated skipped)        | M7                     |
| M11.1 Document shipped codec/admission behavior and qualify final tree         | VALIDATED | `physical-storage-strategies.md`, APSE README/qualification, Core README, snapshot admission and deadline regression                                | Docs state CPSE default/APSE experimental, codec selection/contracts, marker and markerless reopen rules, read-only offline verification, and distinguish the 24-case test matrix from live AWS qualification                   | Focused owner-deadline regression passes; typecheck/build, format, docs, serial tests (126 files passed, 2 skipped; 1,351 passed, 49 skipped), packed packages (9), CPSE API/persistence, APSE historical admission, and diff check all pass         | M1–M10                 |

## Current audit notes

- M1 is validated. Every metadata family has a typed operation; CPSE and APSE
  consumers pass explicit global or namespace contexts. JSON adaptive-envelope
  inference and the generic `unknown` metadata dispatcher are removed.
- M1 final evidence: `pnpm typecheck:only`; six focused metadata, physical,
  control-head, and codec-combination suites (86 tests passed).
- M1 contract-boundary regression replaced the derived `Pick` policy type with
  the named semantic `PersistedIndexPolicy`; physical boundary and metadata tests
  pass (43 tests).
- M2.1 manifest round trips for JSON, Segmented, and Binary preserve physical
  layouts, lineages, maintenance metadata, and codec identity.
- M2.2 fixed two omissions: `cloneSnapshot()` dropped `physicalCodecIdentity`,
  and same-generation rebase validation did not compare it. Commit candidate
  construction now also carries the identity explicitly.
- M2.3 fixed a classic-engine GC failure: layout auxiliary references now expose
  validation to the collector. CPSE and APSE Binary lifecycle tests verify
  publication, reuse, schema evolution, historical decoding, rollback,
  recreation/lineage, reopening, offline recovery, reachability, and collection.
- M2 final targeted evidence: ten metadata, codec, transaction, schema,
  reliability, layout, and physical-design suites (106 tests passed), plus the
  focused CPSE/APSE Binary lifecycle suite (2 tests passed).
- Final qualification passed: `pnpm typecheck:only`, `pnpm build`,
  `pnpm format:check`, `pnpm validate:docs`, and serial `pnpm test:run
--no-file-parallelism` (124 files passed, 2 skipped; 1,291 tests passed,
  49 skipped). `pnpm pack:check:built`, CPSE persisted-format compatibility,
  APSE historical admission, and `git diff --check` passed.
- Public codec API gate passed against the documented CPSE baseline after
  making `physical/contracts/physical-codec.d.ts` the explicit codec extension
  boundary and allowing only the additive `DuraxisDatabaseOptions.physicalCodec`
  overload. The packed TypeScript consumer implements a custom codec entirely
  through `@duraxis/core/codecs`, without casts. Evidence: build, API checker
  (231 declarations; runtime exports unchanged), and `pnpm pack:check:built`.
- M3.1 extracted preparation, validation, descriptor binding/copy and persisted
  byte selection into `physical/shared/records/record-lifecycle.ts`. Classic,
  adaptive layout-backed and adaptive layout-independent adapters now consume
  it. The first focused run found and fixed missing binding restoration after
  APSE verification. Typecheck and three focused suites pass (40 tests).
- M3.2 regression coverage exercises all six engine/built-in codec pairs and a
  custom codec with distinct prepared and persisted JSON bytes. It confirms
  copy/reference/verification/decode continuity and that opaque writes never
  invoke document finalization. Typecheck and focused suites pass (40 tests).
- Final qualification: `pnpm typecheck:only`, `pnpm build`,
  `pnpm format:check`, `pnpm validate:docs`, and
  `pnpm test:run --no-file-parallelism` passed (124 files; 1,292 passed,
  49 skipped). `pnpm pack:check:built` passed for 9 tarballs; CPSE API check
  passed (231 declarations, runtime exports unchanged); CPSE compatibility
  passed for Memory, Disk, and S3 test transport JSON/mixed records and large
  pages; historical APSE admission passed with 10 initialization races;
  `git diff --check` passed. This was the M3 checkpoint before M4 work.
- M4.1 separates reference/object authentication from codec structural validation
  and logical decoding. Decoded validation results are bound to verified bytes
  and consumed once; independent structural validation supports selective decode
  without full document decode. Decode plans preserve schema, layout, authenticated
  reference and logical/persisted/structural limits. Binary range capability now
  requires an authenticated directory and a range-capable resolved layout on the
  actual representation. Integrity scans authenticate opaque objects without
  decoding them as documents. Typecheck and three focused suites pass (34 tests).
- M4.2 exercises all three materialization paths: decode-once structural validation
  reuses its document; a custom independently validated codec selectively decodes
  complete bytes with schema/reference/limit context and no full decode; Segmented
  and Binary authenticated projections use range reads. Projection tests confirm
  range corruption propagates without a complete-read fallback. Typecheck and four
  focused suites pass (48 tests).
- M4 final qualification passed after rebuilding the workspace packages:
  `pnpm typecheck:only`, `pnpm build`, `pnpm format:check`, `pnpm validate:docs`,
  and `pnpm test:run --no-file-parallelism` (124 files passed, 2 skipped;
  1,295 tests passed, 49 skipped). `pnpm pack:check:built` passed for 9 tarballs;
  CPSE API compatibility passed (231 declarations, runtime exports unchanged);
  CPSE persisted-format compatibility passed for Memory, Disk, and S3 test
  transport JSON/mixed records and large pages; APSE historical admission passed
  with 10 initialization races; `git diff --check` passed. M5–M11 remain pending.
- M4 residual contract gate now exports the three decoding/validation types,
  requires `records.validate()` at factory admission, and carries the original
  authenticated reference and limits through validation. The selective custom
  codec regression confirms those exact values reach validation; validation
  evidence is reusable only for unchanged bytes and a matching decoding context.
- M5.1 adds codec-declared preparation, finalization, verification and decode
  working bounds. Record preparation admits those bounds before codec execution,
  retains reservations with the prepared descriptor, and transaction staging
  transfers that reservation through replacement, commit and rollback. Write
  plans are lazy and commit reserves before encoding. A transaction-owned input
  lease is not charged again by shared preparation. Full decoding reserves only
  when no validated document is available; opaque and pre-encoded writes retain
  their existing boundary.
- M5.2 tests all six CPSE/APSE × JSON/Segmented/Binary record preparation and
  reservation-transfer combinations, shared and distinct backing buffers,
  prepared/persisted size differences, custom finalization overhead, rejection
  before encode, replacement, commit, rollback, cancellation, validation cache
  retention, projection cache retention, and cached write reuse after an
  injected publication CAS retry. Targeted suites passed: 67 tests.
- M5 final qualification passed: `pnpm typecheck:only`, `pnpm build`,
  `pnpm format:check`, `pnpm validate:docs`, and serial
  `pnpm test:run --no-file-parallelism` (124 files passed, 2 skipped;
  1,314 passed, 49 skipped). `pnpm pack:check:built` passed for 9 tarballs;
  CPSE API compatibility passed (231 declarations, runtime exports unchanged);
  CPSE persisted-format compatibility passed across Memory, Disk and S3 test
  transport JSON/mixed records and large pages; APSE historical admission passed
  with 10 initialization races; `git diff --check` passed. M6–M11 remain pending.
- M6 final qualification passed on the current tree: typecheck/build, format and
  documentation validation, serial tests (125 files passed, 2 skipped; 1,323
  tests passed, 49 skipped), packed-package checks (9 tarballs), CPSE API
  compatibility (231 declarations, runtime exports unchanged), CPSE persisted
  compatibility on Memory/Disk/S3 test transport, APSE historical admission
  (10 initialization races), and `git diff --check`. M7–M11 remain pending.
- M7 residuals: temporary referential-action reservations transfer atomically
  into the transaction scope; logical and structural validation run even without
  an optional resource scope; foreign-key reads retain schema, authenticated
  reference, limits and resources. Focused resource, size and foreign-key tests
  passed.
- M7.1 runtime validation checks operation discriminants and layout dependencies,
  page key/value representations, safe byte bounds, record descriptor sizes and
  SHA-256 bindings, and authenticated range plans against their original reference
  directory. Invocation-time bounds are checked before codec encoding. Focused
  typecheck and codec/size/projection tests passed.
- M7.2 custom codec regressions exercise page, metadata and reference operations
  in actual CPSE and APSE transactions followed by reopen and reads. Existing
  tests cover mixed self-describing/layout-bound records, distinct prepared and
  persisted bytes, finalization, selective decoding, and authenticated range
  reads. Validation: `pnpm typecheck:only` and five targeted suites, 87 tests
  passed. M8–M11 remain pending.
- Final-suite follow-up propagated the configured structural depth into transaction
  snapshot reads and secondary-index rebuild/change reads. JSON verification bounds
  now include the logical structure budget, while validation separately checks the
  configured structural byte/depth limits and rejects a codec that exceeds its
  declared verification working bound. The runtime validator is in the shared
  implementation layer, leaving `physical/contracts` domain-only. Focused evidence:
  document-safety (20 passed), physical-boundaries and codec combination suites.
- M7 final qualification passed on the completed tree: `pnpm typecheck:only`,
  `pnpm build`, `pnpm format:check`, `pnpm validate:docs`, and
  `pnpm test:run --no-file-parallelism` (125 files passed, 2 skipped; 1,330
  passed, 49 skipped). `pnpm pack:check:built` passed for 9 tarballs; the CPSE
  API gate passed (231 declarations, runtime exports unchanged); CPSE persisted
  compatibility passed across Memory, Disk and S3 test transport; APSE historical
  admission passed with 10 initialization races; and `git diff --check` passed.
  M8–M11 remain pending.
- M7.3 corrected factory member validation to use ordinary property lookup, so
  prototype-backed components and page representations are accepted. Runtime
  validation now explicitly accepts both `RecordValidationResult` variants and
  rejects malformed returns while the lifecycle `finally` releases reservations.
  Counter instrumentation is per engine and verifies page/reference/metadata
  reads after reopen. Evidence: typecheck and codec combination suite (35 passed).
- M8 adds a codec-independent, canonical composition identity stored under the
  namespace as an immutable conditional-write object. It records engine identity
  and persisted codec format identity, never constructor names. It is written
  before the first manifest; matching initialization can resume after a crash,
  while a competing composition is rejected without writes. Legacy admission
  recognizes only supported CPSE JSON/Segmented and APSE Binary V1 manifest
  headers without rewriting them. Classic, adaptive, and offline recovery paths
  now admit before format-specific manifest/control-head decoding. Offline
  inventory recognizes both composition markers and APSE-owned objects.
- M8 admission regressions verify decoder non-dispatch on mismatch, unchanged
  storage on rejection, corrupted marker rejection, marker-only initialization
  resume, matching/competing concurrent initialization, and markerless historical
  APSE reopen. Existing CPSE historical compatibility remains covered by fixture
  and cross-version qualification; Disk and S3 SDK test transport run the full
  codec reopen/mismatch matrix plus concurrent matching/competing composition
  admission with no mutation after rejection. Focused validation: typecheck,
  core suites, and Disk/S3 conformance suites passed.
- M8 follow-up split read-only composition inspection from initialization.
  Offline recovery now rejects marker-only namespaces without publishing a
  manifest; a regression snapshots listed object versions and bytes before and
  after rejection. Normal CPSE open still resumes the same marker-only namespace.
  The concurrent conformance test now races CPSE JSON and APSE Binary from empty
  Memory, Disk, and S3 test-transport namespaces; the winner is discovered from
  the marker, the manifest wire header is checked against it, matching reopen
  succeeds, and the losing engine records zero successful puts. CPSE cold/warm
  GET counts are measured: marked namespaces remain at one identity plus one
  manifest read; legacy namespaces fall from one identity plus two manifest
  reads to one plus one by reusing the admission-validated manifest. Six focused
  suites passed (73 tests).
- M8 admission now runs inside the snapshot `OperationOwner` and passes its
  bounded storage view, resource scope, and cancellation signal into the engine.
  CPSE legacy admission still performs one manifest GET, and its returned object
  is reused by snapshot acquisition. Exact `maxStorageReadBytes` succeeds and
  limit-minus-one rejects for CPSE legacy and markerless APSE Binary. Offline
  verification passes its inspected object through a read-only driver pinned to
  the inspected version and bytes. Missing/changed manifest races produce an
  ownership conflict; the verifier's admission cannot write, and marker-only
  normal initialization remains covered. Typecheck and three focused suites
  passed (90 tests). A gated identity read confirms the snapshot operation
  signal reaches admission and database closure cancels that pending read.
- M10.1 fixed the DBF1 persistence assertion to use the configured namespace's
  physical object prefix, require a nonempty object list, verify every stored
  record header, and retain the committed reopen/decode assertions. APSE
  projection tests instrument the actual grouped field decoder and full decoder;
  supported range plans call the selective decoder and never call full decode.
  Two focused suites passed (49 tests).
- M10.2 evidence covers built-in metadata family round-trips/delegation, layout
  publication/evolution/rollback/reopen for both engines, custom mixed
  self-describing/layout-bound records, and instrumented custom page/reference/
  metadata operations. A custom finalized JSON representation is committed and
  read after reopen through CPSE and APSE; stored trailer bytes and finalizer
  invocation counts are checked. Four focused suites passed (121 tests).
- M10.3 ran the explicit driver matrix: CPSE/APSE × JSON/Segmented/Binary/custom
  on Memory, Disk, and S3 SDK test transport. Verbose Vitest output listed all
  eight cases per driver (24 total); all passed. The Disk and S3 suites also ran
  their competing-composition race tests (26 passed total; 36 unrelated Core
  cases were filtered in this matrix verification command). No live AWS was used.
- M8 follow-up through M10.3 final gates passed: `pnpm typecheck:only`,
  `pnpm build`, `pnpm format:check`, `pnpm validate:docs`, serial
  `pnpm test:run --no-file-parallelism` (126 files passed, 2 skipped; 1,350
  passed, 49 skipped), and `pnpm pack:check:built` (9 packages). CPSE public API
  comparison passed against built baseline `51989ee` (231 declarations, runtime
  exports unchanged); CPSE persistence compatibility passed on Memory, Disk, and
  S3 test transport; APSE historical admission passed with 10 initialization
  races; `git diff --check` passed. Generated API reference/catalog sources were
  refreshed solely to satisfy the documentation source-digest validator. M11
  remains pending and untouched.
- M11.1 deadline regression first reproduced a late snapshot caller when the
  composition identity GET ignored abort. Snapshot acquisition now races the
  admission promise through the existing `OperationOwner.wait()` path. The
  focused test confirms rejection after the owner deadline while the driver's
  pending-operation and working-byte reservations remain held until the GET
  settles, then release. The legacy manifest is still fetched once and reused.
- M11.1 documentation now describes CPSE as default, APSE as experimental and
  opt-in, codec selection/contracts, immutable composition identity, supported
  markerless reopen paths, and read-only offline verification. The 24-case
  conformance matrix is explicitly distinguished from live AWS qualification.
  API-reference/catalog generation was required because the documented source
  digest includes `duraxis-database.ts`; generated references were refreshed and
  formatted without changing public signatures.
- M11.1 final gates passed: `pnpm typecheck:only`, `pnpm build`,
  `pnpm format:check`, `pnpm validate:docs`, and
  `pnpm test:run --no-file-parallelism` (126 files passed, 2 skipped; 1,351
  passed, 49 skipped). `pnpm pack:check:built` passed for 9 packages. The CPSE
  public API check against baseline `51989ee` passed (231 declarations; runtime
  exports unchanged); CPSE persistence compatibility passed on Memory, Disk and
  S3 test transport; APSE historical admission passed with 10 initialization
  races; and `git diff --check` passed. No live AWS test was run; APSE remains
  experimental and is not production-qualified by this codec-refactoring work.
- M9.1 call-graph audit found the classic reference strategy's optional UTF-8
  fallback was unused: both runtime callers supply the injected ReferenceCodec.
  That fallback is removed and codec access is required. Statistics restoration
  and adaptive control-head parsing no longer use broad double assertions.
  Historical segmented-record parsing, legacy synthetic-layout validation and
  the public storage-key namespace adapter remain because existing call sites
  and persisted fixtures still depend on them. Static boundary regression
  confirms engine paths delegate through contracts without codec-name branches.
- M8 follow-up and M9.1 qualification passed: `pnpm typecheck:only`, `pnpm build`,
  `pnpm format:check`, `pnpm validate:docs`, and serial
  `pnpm test:run --no-file-parallelism` (126 files passed, 2 skipped;
  1,344 passed, 49 skipped). `pnpm pack:check:built` passed for all 9 packages;
  CPSE public API compatibility passed (231 declarations, runtime exports
  unchanged); CPSE persisted-format compatibility passed bidirectionally for
  Memory, Disk, and S3 test transport JSON/mixed records and large pages; APSE
  historical admission passed with 10 initialization races; and `git diff
--check` passed. M10–M11 remain pending.
