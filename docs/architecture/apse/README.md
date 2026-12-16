# Adaptive Physical Storage Engine

APSE remains experimental and unselectable. CPSE remains the default and only
composed runtime engine. The implementation below provides working binary codecs,
authenticated materialization, and immutable layout preparation. It does not yet
provide a complete APSE database. Formats remain experimental and may change
together with their golden fixtures; no historical experimental readers exist.

## Milestones in dependency order

- [x] Binary hardening: DBM-bound compact/grouped/selective policies, derived fixed offsets, presence-only null/missing metadata, present-variable lengths, omitted empty additional maps, compact DBP child references, bundled integrity-equivalent codec benchmarks.
- [x] Binary metadata and references: namespace-bound control heads/manifests, commits, statistics, locks/leases/fencing, outcomes, sequences, idempotency, fixed index policy codecs and content-addressed DBM references.
- [x] Layout storage prerequisites: immutable conditional writes, bounded on-demand authenticated reads and cache, explicit historical references, schema candidate preparation, removal/recreation handling, cancellation and uncertain-write reconciliation.
- [ ] Transactional layout publication: connect layout roots to manifests, snapshot cloning, rebase, schema publication, recovery, verification, history and GC. The layout store currently prepares candidates only.
- [ ] Direct binary transaction preparation and integrated reads: preserve public `PendingWrite` while replacing JSON staging in all APSE mutation, foreign-key, sequence, retry and pending-write paths; bind decoding to snapshot-authenticated references.
- [ ] Database projection qualification and CBO integration: shared materialization handles inline nulls, missing fields, physical sorting, grouped authentication, deduplicated reads and accounting; real database query paths, richer cost estimation and layout caching still need integration.
- [ ] Namespace admission and factory activation: conditional initialization at the authoritative control key, CPSE/APSE/older-runtime races, corrupt/unsupported identity rejection and unknown-outcome handling. No APSE runtime option is exposed yet.
- [ ] Persisted per-index policies: current codec stores fixed page limits; root-bound historical policy selection, leaf/internal capacities, target occupancy and adaptive fanout remain unfinished.
- [ ] Physical Design Optimizer: bounded workload sampling, objectives, coherent cost units/pricing, confidence, conservative fallbacks, amortized costs, hysteresis/cooldowns/budgets and diagnostics.
- [ ] Explicit bounded Copy-on-Write reorganization, validation, concurrent-change exclusion/reconciliation and atomic root/policy publication.
- [ ] Explicit isolated physical migrations, administrative metadata transfer semantics, equivalence validation and cutover.
- [ ] Full differential/failure/external-consumer qualification and Memory/Disk/S3 database benchmarks. Automatic maintenance remains disabled.

## Binary decisions

DBF accepts normalized logical documents and writes binary without JSON staging.
Only numbers and booleans receive fixed-width slots. Known string/date fields use
raw reversible text with one encoding byte and a directory-derived byte length;
ordinary strings are never padded. Nested JSON remains recursively binary. UTF-8
preserves well-formed strings; canonical UTF-16 preserves lone surrogates.

DBM persists one of three authentication policies:

- `compact`: no field/group digests or metadata digest; complete-object verification is mandatory and projections plan complete reads.
- `grouped`: groups of four present fields in physical order share one authenticated range, reducing digest bytes and requests for neighboring fields.
- `selective`: each present field is independently authenticated, allowing narrow reads even beside large fields.

Offsets and widths of fixed fields come from DBM. Only present variable fields
have length entries. Missing/null fields have no directory entries or digests;
null is an authenticated inline value, never a zero-length read or digest sentinel.
Empty additional-field maps have no payload. Layouts permitting additional fields
currently choose complete reads explicitly, preserving valid queries.

The shared materializer sorts physical ranges before coalescing, rejects invalid
bounds/overlap/digest inconsistencies, and fetches a shared group once. Real Memory
range tests verify metadata-only null projection, cache reuse, sorted/coalesced
selective reads and grouped reads without full-object verification. This is not
yet a qualification of database joins, aggregates, pagination or pending writes.

DBP stores raw ordered keys and values. Internal nodes with APSE child references
store the namespace prefix once and each UUID/digest pair in 48 raw bytes. The
logical key encoding and shared B+Tree algorithms remain unchanged. The shared
immutable snapshot cache now obtains page digests through the reference strategy.

## Metadata and layouts

Each binary metadata family has its own identity/version/checksum and includes the
logical namespace. `DBH1` carries engine `adaptive`, engine version 1, control
revision, generation, roots, fencing and embedded manifest. Manifest, ownership
and statistics semantic validators are shared with CPSE; CPSE wire codecs and
golden bytes are unchanged. Metadata never round trips through a JSON encoder.

References use canonical Base64url tokens externally and raw bytes in compact DBP
children. Tokens bind UUIDs, SHA-256 digests, layout identity and bounded record
lengths. Layout objects are content-addressed within their namespace. Cache hits
never substitute a current/latest layout for the requested historical identity.

`AdaptiveLayoutStore` prepares immutable layouts and candidate root maps without
publishing them. Conditional collisions and uncertain object writes are accepted
only after verifying exact existing bytes. A byte-bounded LRU and resource
reservations bound cache/read work; 1,025 persisted layouts are covered in tests
without imposing a 1,024-layout database limit. `LayoutSnapshot` reuses trusted
immutable layouts and has no fixed default count cap. Layout preparation can leave
unpublished immutable objects; reachability/GC integration is still required.

The codec bounds remain 16 MiB, 65,536 logical values and 64 nesting levels;
layouts allow 4,096 historical field identities. These are codec bounds, not new
database resource defaults. The layout store has configurable byte cache/read
limits and accounts temporary work through the supplied resource scope.

## Activation prerequisites

The binary control codec rejects CPSE, foreign namespaces, corrupt identities,
unknown engine versions and inconsistent generations. Its authoritative key is
the same key older runtimes read. This is a codec prerequisite, not an admission
protocol: conditional initialization and initialization races are not implemented.
No integrated APSE writes may be enabled before admission and transactional
layout/read/write paths are qualified. A separate marker ignored by old runtimes
would be insufficient.

The next integration must preserve public/indirect declarations, transaction
publication, immutable-object verification, rollback/rebase, recovery and resource
accounting. Existing public pending-write bytes cannot become JSON-to-binary
compatibility adapters. Historical layout resolution must follow authenticated
record references and the captured transaction snapshot.

## Benchmark evidence

Run `node scripts/bench-apse-codecs.mjs [output.json]`. The [recorded report](codec-benchmark.json)
contains source fingerprints, host/runtime, bytes, p50/p95/p99, throughput and CPU
for ASCII, sparse, Unicode and large projection records, plus page/validation/
hexadecimal/Base64/checksum component measurements. Bundled Node ESM replaces Vite
SSR execution. Every encode includes a complete-object SHA-256, and every complete
decode verifies it; segmented/APSE internal authentication is also checked.

Compact removes per-field authentication metadata, grouped amortizes digests, and
selective preserves independently verifiable reads. Results establish tradeoffs,
not a universal winner or production defaults. DBF CPU and small-record overhead
remain material regressions against JSON on some cases. Native known-field text
encoding, direct fixed-region writes and immutable layout reuse reduce avoidable
work without dropping validation. Repeated JS validation, logical-size accounting
and stronger internal integrity still have costs requiring further profiling.

These measurements contain no database latency, physical driver traffic,
allocation profiles, amplification or currency estimates. Projection request/byte
counts in the report are codec plans, not measured storage traffic. Memory range
tests are correctness evidence, not Disk/S3 performance evidence.

See [binary formats](formats.md) for exact wire rules and current family identities.

## Validation evidence (2026-12-16)

- Workspace build and type checks passed.
- Full suite passed with `pnpm exec vitest run --no-file-parallelism`:
  1,158 tests passed, 56 skipped; 113 files passed, two skipped.
- The initial run overlapped compatibility/type checks and hit two existing
  test timeouts. Both affected files passed alone (16 tests), then the complete
  serial suite passed. Test limits and assertions were unchanged.
- All 231 public declaration exports, constructors, members and indirect types
  match built `main` at `51989ee`; public runtime exports are unchanged.
- Existing CPSE cross-version checks passed for JSON and mixed records on Memory,
  Disk and S3 test transport, including historical defaults and large pages.
- CPSE golden fixtures and architecture boundary checks passed. These checks do
  not qualify an integrated APSE runtime or external APSE consumers.
