# Adaptive Physical Storage Engine

APSE is under implementation. CPSE remains the only selectable runtime strategy.
The binary components below are executable and tested, but are not yet a database
engine. They must not be connected to database writes before namespace admission,
binary metadata and atomic layout publication are implemented and qualified.

## Milestones

- [x] Specify DBM, DBF and DBP V1 codec layouts and invariants.
- [x] Implement bounded primitives, canonical varints and binary logical JSON values.
- [x] Compile immutable entity layouts with historical field IDs and explicit snapshot resolution.
- [x] Encode/decode schema-aware DBF records directly from normalized documents.
- [x] Authenticate known-field DBF projections using trusted directory/field digests.
- [x] Encode DBP pages and exercise shared B+Tree algorithms with fixed byte policies.
- [ ] Publish layouts atomically with schemas and route transaction preparation without JSON staging.
- [ ] Qualify projection scheduling, CBO costs, limits and cancellation through database execution.
- [ ] Encode all Core metadata families as binary and qualify namespace admission against old runtimes.
- [ ] Compose and explicitly select APSE through the existing factory.
- [ ] Implement adaptive policies, the Physical Design Optimizer and root-bound historical policies.
- [ ] Implement bounded, explicitly authorized Copy-on-Write reorganization.
- [ ] Implement isolated, validated physical migrations and explicit cutover.
- [ ] Qualify differential database behavior, failure injection and external consumers on every driver.
- [ ] Benchmark database workloads and establish validated runtime defaults.

## Decisions and limits

The implementations live in `packages/core/src/physical/strategies/adaptive/` and
depend on logical types, shared B+Tree algorithms and physical contracts. They do
not import CPSE implementations. No public API or stable CPSE bytes change.

DBF accepts **normalized** logical JSON documents. Dates remain normalized date
strings. UUID strings retain their exact spelling. Only numbers and booleans get
fixed-width storage: neither strings nor date strings receive padding or lossy
conversions. Numbers use finite IEEE-754 doubles, including signed zero.

The codec ceiling is 16 MiB, 65,536 logical values and 64 levels of nesting. Layouts
have at most 4,096 historical field identities. These are codec bounds, not new
database resource defaults. A future integration must retain stricter configured
resource limits and explicitly reject unsupported documents before publication.

Each immutable layout is identified by the SHA-256 of its complete DBM frame.
`LayoutSnapshot` is a bounded, copied and deeply frozen explicit resolver. It is
not a persisted transaction catalog. Field IDs survive removal and reintroduction
of the same name. Renames currently constitute a new field identity.

DBF directory and field hashes allow selective verification without reading the
remaining payload. The directory hash must be anchored in an authenticated index
reference; hashes supplied by an untrusted caller alone are not an authentication
root. Physical range responses must retain a consistent opaque driver version.
Additional fields round trip through a separate binary map; selective reads for
layouts allowing additional fields explicitly reject and require complete decoding.
There is no automatic codec or strategy fallback.

Fixed page policies are explicitly captured per tree. The shared tree measures DBP
bytes for splitting and merging; the key count is an independent hard ceiling.
No adaptive defaults are inferred. Internal child references currently use exact
binary strings; compact persisted namespace-bound references remain outstanding.

The current projection codec implements the existing internal range contract, but
database cache accounting, range coalescing, null-field scheduling, cost decisions,
and cancellation still require integrated qualification. Its `cacheBytes` estimate
is conservative for directory structures and does not authorize bypassing shared
resource reservations.

## Admission prerequisite

A new ignored marker is insufficient: existing runtimes would still observe an
empty classic manifest and initialize it. APSE admission must atomically establish
an incompatible, authenticated engine identity at the **same authoritative control
key older runtimes read**, before any integrated APSE data writes. Initialization
must use conditional creation and fail closed on existing classic heads, corruption,
unknown versions and ambiguous publication outcomes. Both engines must reject the
other engine's existing namespace without rewriting it. This protocol and its
old-runtime race tests are not implemented; APSE selection therefore stays disabled.

See [binary formats](formats.md) for the byte contract. None of these experimental
families is a released stable persistence contract yet.

## Measured codec evidence

Run `node scripts/bench-apse-codecs.mjs` (optional output filename as the first
argument). The [recorded sample](codec-benchmark.json) includes runtime, host,
methodology, percentiles, throughput and limits. It measures codecs only. It does
not qualify an APSE database, storage drivers or any monetary savings.

For the recorded ASCII-heavy document, DBF uses 2,369 bytes versus 2,094 JSON bytes
(13.1% more); the 32-entry DBP leaf uses 2,354 versus 3,345 CPSE page bytes (29.6%
less). DBF encoding and decoding remain slower in this microbenchmark. Per-field
hashes, bounds/type checks and logical byte accounting add work; record comparisons
also exclude CPSE's outer reference verification and are not equivalent integrity
measurements. No production performance improvement is claimed.

The first investigation replaced unconditional UTF-16 with canonical UTF-8 for
well-formed strings (retaining exact UTF-16 for lone surrogates), cached identities
only for compiler/decoder-owned immutable layouts, removed duplicate page value
decoding during measurement, and used native UTF-8 size measurement plus escape
corrections for JSON byte accounting. Remaining CPU and small-record metadata costs
need representative bundled-runtime profiling and broader workloads before defaults
or production qualification can be established.
