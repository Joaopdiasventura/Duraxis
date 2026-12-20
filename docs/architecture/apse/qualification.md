<p align="center">
  <img src="../../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# APSE qualification and measurements

APSE remains experimental. Implementation gates are listed in the
[milestone checklist](README.md#milestone-checklist). Passing checks below does
not imply production qualification or real S3 evidence.

[Qualification results](qualification-results.json) record benchmark evidence,
driver classifications and remaining APSE limits. APSE remains experimental:
codec conformance does not imply universal performance superiority or production
qualification. The physical codec composition matrix contains 24 test cases
(CPSE/APSE × JSON/Segmented/Binary/custom × Memory/Disk/S3 SDK test transport).
The S3 cases use a fake SDK transport and are not live AWS validation.

The M11.1 workspace gates and current serial-suite counts are recorded in the
[physical codec refactoring tracker](../physical-codec-refactoring-progress.md).
That run distinguishes the 24-case matrix from full serial tests and from
published-runtime compatibility checks. Final package validation covers nine
tarballs and external ESM, CommonJS, TypeScript, NestJS lifecycle and CLI
migration/setup consumers without publishing.

## Reproducible validation

```console
pnpm build
pnpm typecheck:only
pnpm exec vitest run --no-file-parallelism
pnpm exec vitest run apse physical-design physical-migration bptree --no-file-parallelism
pnpm docs:api
pnpm validate:docs
```

For a built Core baseline at main `51989ee`, set `CPSE_BASELINE_CORE_PATH` to its
`packages/core/dist/index.js`, then run:

```console
node scripts/check-cpse-public-api.mjs
node --experimental-strip-types scripts/qualify-cpse-compatibility.mjs
```

The declaration checker retains all 231 original exports, existing overload and
indirect-type checks, including rejection of exposed internal strategy contracts.
It explicitly allows only the three deliberate additive administrative methods.
CPSE JSON/segmented golden fixtures and existing public constructor signatures
remain checked. Memory, Disk and S3 test transport have cross-version CPSE checks.

Set `APSE_HISTORICAL_CORE_PATH` to published Core 1.1.2's extracted `dist/index.js`
(with its published `@duraxis/storage@1.1.0` dependency resolvable), then run:

```console
node scripts/qualify-apse-admission.mjs
```

The admission test checks no writes into an existing APSE namespace, a forced
historical-runtime initialization winner and ten competing initialization races.
This is published-runtime evidence, separate from the built-main comparison.

New namespace admission uses a codec-independent immutable `composition` marker
that binds engine identity and codec `formatIdentity` before the manifest is
interpreted. Matching normal opens resume marker-only initialization. Supported
markerless APSE Binary V1 databases retain their historical reopen path; other
markerless experimental compositions are rejected. Offline verification never
initializes a namespace or writes a marker or manifest; disappearance or change
of the inspected manifest is reported as a conflict.

Automated APSE tests include binary golden wire digests, malformed input and
bounded codecs, randomized B+Tree updates/deletes under independent policies,
historical layouts/lineage, snapshot reads, rebase, rollback, generated values,
sequences, foreign keys, receipt replay prevention, queries/projections/joins/
aggregates/pagination, physical statistics persistence/invalidation, lost commit
responses, history checkpoints, GC, recovery, failed layout/rebuild publication,
migration interruption/resumption and destination/source generation changes.
ORM projected saves, Nest configuration/shutdown and Disk CLI migration are tested.

## Integrated benchmark

After building, run the sequential benchmark without overlapping other validation:

```console
node --experimental-strip-types scripts/bench-apse-runtime.mjs
```

Optional environment variables: `APSE_RUNTIME_DRIVERS` (comma-separated memory,
disk,s3-test-transport), `APSE_RUNTIME_SAMPLES` (default 30) and
`APSE_RUNTIME_RECORDS` (default 64). Wide records populate 64 additional declared
fields; sparse records contain only the primary ID and group. An optional first argument selects the JSON
artifact path. [Recorded measurements](runtime-benchmark.json) contain runtime,
host, source/build SHA-256 fingerprints, pricing assumptions and per-operation
samples. [Codec measurements](codec-benchmark.json) are separate microbenchmarks.

All six modes use the same mixed small/sparse/Unicode/wide/64-KiB logical dataset
and resource configuration: CPSE JSON, CPSE segmented, APSE compact, grouped,
selective and adaptive index policy selection. Common workloads cover point/range/
projection/join/aggregate reads, inserts, indexed updates, deletes and batches.
Canonical final-state hashes must match across modes and drivers. Storage is
inventoried after these common workloads, before APSE-only index/record conversion;
post-maintenance storage, maintenance latency and subsequent point/projection
queries are reported separately. The adaptive mode uses observed field combinations
for record selection.

Artifacts report throughput, empirical p50/p95/p99, operation process CPU, observed
RSS/heap peaks, shared resource high-water marks, Core persisted bytes, driver
envelope/traffic bytes where available, requests, input/result amplification,
tree height/occupancy, directory/layout cache information and estimated monetary
costs under explicit illustrative pricing. Inventory/history includes retained CoW
objects; no GC runs during measurement. Throughput counts active operation time.
CPU is integrated process CPU, not a separately instrumented encode/decode timer.
Small sample percentiles are descriptive, not statistically qualified tail SLAs.

The recorded Windows/Node 24.21.0 run used 30 samples and 64 initial records per
configuration. All 18 configurations (six modes across Memory, Disk and the S3
test transport) produced the same canonical logical-state SHA-256. All 135 recorded
source/build fingerprints matched the measured implementation. Selected Memory
results, before physical reorganization:

| Mode           | Projection p95 (ms) | Projection read bytes, 30 operations | Retained Core bytes after common workloads |
| -------------- | ------------------: | -----------------------------------: | -----------------------------------------: |
| CPSE JSON      |               2.032 |                              775,102 |                                  3,955,154 |
| CPSE segmented |               2.694 |                              441,198 |                                  4,549,127 |
| APSE compact   |               1.380 |                              850,224 |                                  4,807,031 |
| APSE grouped   |               1.071 |                              464,470 |                                  5,109,365 |
| APSE selective |               1.333 |                              478,028 |                                  5,187,861 |
| APSE adaptive  |               1.548 |                              850,224 |                                  4,807,031 |

These are descriptive measurements from one sequential run. APSE retained more
bytes for this workload, including administrative and historical CoW objects;
binary storage did not universally reduce storage or transferred bytes. Compact
and adaptive initially use the same record organization. After explicitly
authorized, amortized conversion, the adaptive mode selected selective records;
its projection p95 was 1.006 ms and 30 projections read 255,012 bytes. The artifact
separately records rebuild/conversion costs and post-maintenance queries.

[Before-change benchmark](runtime-benchmark-before.json) and the CPU profiles
retain the investigated regression evidence. The subsequent run followed the
single-validation DBH1 change described below. This comparison is not a controlled
estimate of its speedup; shared process state and run-to-run noise also differ.

For an integrated CPU sampling profile:

```console
node --cpu-prof --cpu-prof-dir=.cache --experimental-strip-types scripts/bench-apse-runtime.mjs .cache/apse-profile-benchmark.json
```

Binary storage is not assumed faster or smaller. The recorded results retain
regressions. Policy-specific projections trade authentication metadata and requests
against transferred payload. Native records can still incur validation,
logical-size accounting, layout lookup and hashing costs.

## Remaining qualification

- Actual Memory and Disk runtime evidence is available. S3 evidence uses the SDK
  test transport only: it omits real network latency, provider behavior and billing.
- Real S3 credentials/infrastructure are not supplied by this qualification run.
  Real S3 qualification is pending; no real-service performance is claimed.
- S3 physical migrations require a proven distributed exclusion protocol or
  verified exclusive ownership capability. They currently reject safely.
- Cyclic migrations must fit a complete atomic batch; larger cycles and future
  unknown-format readers are unsupported. Learned field-combination selection and
  conservative fallbacks have automated coverage.
- Cache/CPU/authentication model calibration, separated encode/decode CPU,
  production scale/tail measurements and exhaustive failure/concurrency matrices
  remain unfinished. Conservative estimates and explicit forecasts are identified
  as estimates. Automatic background physical reorganization remains disabled.

## CPU evidence and live-provider reproduction

[Before](runtime-profile-before.json) and [after](runtime-profile.json) V8 CPU
sampling summaries retain the compressed raw profiles and their SHA-256 identities.
They identify record/value encode/decode stacks and shared hot functions. Inclusive
sample phases overlap; sampled durations are estimates, separate from the measured
process CPU in the database benchmark. A targeted change reuses the manifest already
validated while decoding DBH1, removing duplicate normalization without dropping any
semantic/integrity validator or changing bytes. Golden metadata and malformed-input
tests passed after this change. Resource-size accounting and validation remain
intentional CPU costs.

For a dedicated existing live test bucket with the AWS credential chain configured,
run the same integrated workload explicitly (PowerShell example):

```powershell
$env:DURAXIS_S3_INTEGRATION = "1"
$env:DURAXIS_S3_TEST_BUCKET = "your-dedicated-test-bucket"
$env:DURAXIS_S3_TEST_REGION = "us-east-1"
$env:APSE_RUNTIME_DRIVERS = "s3-live"
node --experimental-strip-types scripts/bench-apse-runtime.mjs .cache/apse-live-s3.json
```

No live operation runs without the explicit flag and bucket. A configured endpoint
(including SDK endpoint overrides) is labeled as provider-unverified, and cannot be
reported as real AWS S3 evidence. Each mode uses a generated isolated driver prefix;
the physical S3 prefix is printed before writes and retained in the artifact. The
runtime ownership lease is closed, while test objects remain for operator
inspection and cleanup. This command was not run against a live provider here.

## Binary and runtime measurements

The M6 codec evidence consists of isolated-process runs on Node `v26.13.1`, Linux
x64, AMD Ryzen 5 4600G. Each run used 100 warmups and 300 timed operations for
each codec/workload. Process CPU usage is reported in microseconds per operation;
latencies are empirical p50 values. The complete machine-readable runs, including
all codecs, workloads, source fingerprints and methodology, are
[before](codec-benchmark-m6-before.json) and
[after](codec-benchmark-m6-after.json). These are single runs, so small changes
are directional and not release-grade confidence intervals.

| Workload / codec    | Bytes before → after | Encode CPU µs/op before → after | Decode CPU µs/op before → after |
| ------------------- | -------------------: | ------------------------------: | ------------------------------: |
| Sparse CPSE JSON    |              43 → 43 |                     5.15 → 4.14 |                     4.40 → 6.72 |
| Sparse APSE compact |              74 → 74 |                   28.73 → 29.01 |                   22.19 → 13.75 |
| Wide CPSE JSON      |      65,606 → 65,606 |                   98.13 → 94.79 |                   85.12 → 89.40 |
| Wide APSE compact   |      65,646 → 65,646 |                 210.21 → 174.61 |                 166.46 → 139.43 |

APSE wide-record process CPU fell in this run, while sparse encoding stayed flat;
the APSE sparse object remained 72% larger than CPSE JSON. The measured p50s varied
more than some CPU deltas. No binary format change passed the compatibility and
total-cost bar, so DBM/DBF/DBP v1 bytes remain frozen. The codec harness does not
measure allocations, driver I/O or projection latency.

The integrated runtime harness was also run on the actual Memory driver with all
six modes at 64 rows (five operation samples), 1K rows (five samples) and 10K rows
(five samples). The runs are [64](runtime-benchmark-m6-after.json),
[1K](runtime-benchmark-m6-1k.json) and [10K](runtime-benchmark-m6-10k.json). Each
record count produced identical logical state hashes across all six modes. A V8
profile from the 64-row Memory run is summarized in
[runtime-profile-m6.json](runtime-profile-m6.json); its compressed raw profile is
stored beside it. The profile is from the isolated 64-row APSE grouped process.
Five operation samples are too small for tail-latency claims.
Disk and S3 SDK test transport were not included in these M6 after-runs; existing
M5 integration evidence covers those drivers. No real AWS service was used.

The Memory inventory shows APSE compact retains 11.7% more Core bytes than CPSE
JSON at 1K rows (2.23 MB vs 2.00 MB), and 15.4% more at 10K rows (21.44 MB vs
18.59 MB). APSE compact page bytes were 17.1% and 22.9% higher, respectively.
These scale runs use the documented bounded large-record mix and exclude
reorganization for counts above 64 because the existing maintenance query path
exceeds default query working-set limits. They are actual storage observations,
not evidence that APSE meets the storage target.

The 10K retained inventory by mode is:

| Mode           | Core bytes | Page bytes | Pages |
| -------------- | ---------: | ---------: | ----: |
| CPSE JSON      |   18.59 MB |   12.55 MB | 3,700 |
| CPSE segmented |   29.62 MB |   14.07 MB | 3,701 |
| APSE compact   |   21.44 MB |   15.41 MB | 1,657 |
| APSE grouped   |   22.77 MB |   15.90 MB | 1,729 |
| APSE selective |   24.44 MB |   15.90 MB | 1,729 |
| APSE adaptive  |   21.44 MB |   15.42 MB | 1,657 |

The existing runtime benchmark script now accepts 1K, 10K and 100K record counts;
1M requires `APSE_RUNTIME_STRESS=1`. The 100K and 1M workloads were not run in
this session. Repeated warm/cold runs, workload-specific physical-policy
comparison, allocation accounting, retained object category inventory at scale,
and full tree occupancy/write-amplification comparison were not completed. This
is a qualification blocker.

### Performance optimization iteration

The codec harness now times value encoding/decoding, logical byte accounting,
layout compilation/fingerprinting and resolution, SHA-256 digest/authentication,
and full codec operations separately. It also reports expected full-record hash
counts per encode/decode. These are operation-level process CPU measurements;
they do not instrument allocations or claim to count hashes on projection-only
reads. The profile summarizer now includes layout, logical-size and authentication
stacks.

Compiling a new immutable layout used to serialize then decode it again. It now
freezes the already compiled descriptor and fingerprints it once. The unchanged
schema check in `AdaptiveLayoutStore` now maps prior field names rather than doing
a nested field scan. One isolated 1,000-operation codec run measured:

| Schema workload | Compile before (µs/op) | Compile after (µs/op) | Resolution before → after (µs/op) |
| --------------- | ---------------------: | --------------------: | --------------------------------: |
| ASCII           |                  42.78 |                 25.10 |                       0.66 → 0.30 |
| Sparse          |                  28.03 |                 17.40 |                       0.70 → 0.45 |
| Unicode         |                  29.02 |                 18.50 |                       0.11 → 0.11 |
| Wide projection |                  28.34 |                 14.30 |                       0.18 → 0.13 |

These small phase timings show a 40–53% lower layout compile CPU in this run;
sub-microsecond resolution values are noisy. The complete source-fingerprinted
artifacts are [before](codec-performance-before.json) and
[after](codec-performance-after.json). Full APSE decode now accounts for logical
JSON size while decoding, removing the post-decode document traversal without
dropping the authenticated metadata consistency check. A separate comparison
holds the M6 layout implementation constant and compares this decode change:

| Workload        | APSE compact full decode before → after (µs/op) | Change |
| --------------- | ----------------------------------------------: | -----: |
| ASCII           |                                     56.8 → 38.5 |   −32% |
| Sparse          |                                     19.8 → 17.7 |   −11% |
| Unicode         |                                     39.9 → 31.8 |   −20% |
| Wide projection |                                   148.3 → 128.2 |   −14% |

The isolated comparison artifacts are [logical-accounting before](codec-performance-logical-before.json)
and [current](codec-performance-after.json). These are single-process phase
measurements. APSE decode remains slower than CPSE JSON in the tested workloads,
and grouped wide-record decode regressed in this run, so this is a targeted
improvement rather than competitive qualification. Whole-record encode timings
varied substantially and do not establish an encode improvement.

A fresh-process Memory run used 1,000 seed records and 30 operation samples per
mode. It produced the same logical-state hash in all six modes. This is a
competitive observation, not an optimized before/after runtime trial:

| Mode           | Retained Core bytes | Page bytes | Projection bytes / 30 | Projection requests / 30 | Projection p95 (ms) | Insert bytes / 30 |
| -------------- | ------------------: | ---------: | --------------------: | -----------------------: | ------------------: | ----------------: |
| CPSE JSON      |           4,026,392 |  3,336,433 |               440,130 |                      150 |                3.42 |           927,796 |
| CPSE segmented |           5,395,923 |  3,662,510 |               511,310 |                      154 |                3.82 |         1,032,866 |
| APSE compact   |           5,249,191 |  4,562,869 |               456,986 |                      120 |                2.55 |         1,090,322 |
| APSE grouped   |           5,506,937 |  4,729,095 |               456,002 |                      132 |                3.69 |         1,092,494 |
| APSE selective |           5,688,717 |  4,727,259 |               462,638 |                      128 |                3.97 |         1,097,486 |
| APSE adaptive  |           5,247,661 |  4,561,339 |               456,986 |                      120 |                2.63 |         1,090,322 |

The full artifact includes throughput, p50/p95/p99, per-operation CPU, read/write
bytes and requests, resource peaks, tree occupancy, inventories and final-state
hashes: [1K Memory competitive run](runtime-benchmark-competitive-1k.json). Against
CPSE JSON, APSE compact retained 30.4% more Core bytes and wrote 17.5% more bytes
for the insert workload; its projection transferred 3.8% more bytes while making
20% fewer requests. Projection p95 was lower in this sample, while insert p95 was
higher (15.46 ms vs 13.26 ms). APSE therefore does not meet the storage, write
amplification or across-workload latency targets. Peak memory and throughput also
varied by mode, so no universal improvement is claimed.

The codec format remains DBM/DBF/DBP v1 and no bytes were reinterpreted. The
observed record-size and CPU disadvantages do not justify an incompatible format
change without a measured whole-workload benefit. APSE stays experimental until
the larger-scale, repeated and reliability qualification blockers below are
closed.

## M6 changes and release gate

M6 changes cache compiled layout fingerprints and field lookups, resolve projection
groups in one pass, authenticate each fetched APSE group once for batched field
decoding, remove the repeated full-object check during an already-authenticated
primary-index document binding, preserve the configured B+Tree byte maximum apart
from its leaf/internal targets, and use a typed codec capacity condition for tree
splits. The optimizer now estimates transfer and resident bytes from workload
entry sizes and candidate targets instead of multiplying every request by the
maximum page size. The CPSE encoding branch and APSE v1 wire bytes are unchanged.

The full serial suite, published-runtime admission, CPSE cross-version comparison,
documentation validation and external package consumer checks passed. Production
qualification still needs 100K/1M scale measurements, repeated cold/warm samples,
workload-specific page calibration and broader fault, concurrency, recovery and
resource-exhaustion coverage. Live AWS validation is explicitly outside the
release gate and no real AWS qualification is claimed. APSE therefore stays an
experimental, opt-in runtime; CPSE stays the default.

## M7–M17 working-tree continuation (Dec 18, 2026)

This continuation adds optional runtime profiling counters, GC and memory
observations, page inventory snapshots, configurable independent page candidates,
and direct binary APSE B+Tree keys/values. These counters are enabled only with
`APSE_BENCH_DIAGNOSTICS=1` or `APSE_RUNTIME_DIAGNOSTICS=1`; they are dormant in
normal operation. The profile summarizer now separates digest, node validation,
page measurement/encoding/decoding and B+Tree lookup/batch stacks. Raw artifacts:
[M8 codec timing](codec-m8-after.json), [M8 profile counters](codec-m8-profile.json),
[M8 page sweep](runtime-m8-pages-64.json), [M11 instrumented codec](codec-m11-after.json),
[M11 uninstrumented codec](codec-m11-after-unprofiled.json), and
[M11 direct-write follow-up](codec-m11-after-direct-final.json) with its
[allocation counters](codec-m11-after-direct-profile.json),
[1K M8 Memory comparison](runtime-m17-1k-m8.json),
[1K final-build Memory comparison](runtime-m17-1k-final.json), and
[10K M8 Memory comparison](runtime-m17-10k-m8.json). Runtime benchmarks run after
`pnpm build`; the M8 artifacts intentionally do not include the later DBF1 encoder
change.

APSE B+Tree comparisons, lower bounds and validation now use owned byte arrays;
CPSE keeps textual values. DBP1 output remains byte compatible. In separate
single-run page microbenchmarks, APSE encode plus digest moved from 134.3 to
33.0 µs/op and verified decode from 81.2 to 43.2 µs/op. Page bytes were unchanged
(2,354 APSE; 3,345 CPSE). APSE node validation eliminated per-key hex and Base64
conversions; the profile counter artifact shows no such conversions in that
validation path. These are directional observations, not repeated qualification
trials.

The 64-row independent target sweep measured 16.9–18.1 KB current reachable APSE
index pages compared with 30.8 KB for CPSE JSON. Retained APSE CoW page bytes were
151 KB at the 2/4 KiB candidate and 336 KB at 16/16 and 32/32 KiB. Larger targets
did not improve retained bytes in this workload. The sweep is too small to set a
general policy; workload-specific calibration remains open.

DBF1 record encoding now prepares exact variable-field lengths and writes strings
and nested JSON directly into the final record buffer. Golden DBF1 bytes remain
unchanged, and instrumented APSE encoding uses one binary writer allocation for
metadata instead of one writer per variable field. The one-run uninstrumented CPU
comparison varied by workload: sparse compact and wide compact encoding moved
down, while several grouped/selective cases were flat or higher. No general record
encode CPU gain is claimed from these data.

The final-build five-sample 1K Memory run produced identical logical-state hashes
in all six modes. APSE compact retained 2.23 MB Core bytes versus CPSE JSON's
2.00 MB; its range p95 was 60.4 ms versus 43.1 ms, projection p95 was 3.19 ms
versus 5.41 ms, projection bytes were 76 KB versus 73 KB, and insert writes were
197 KB versus 151 KB. Point and projection latency were lower in this sample;
range, aggregate, retained storage and insert bytes remain regressions. Five
samples are descriptive and do not establish tail performance.

The M8 10K Memory run also matched the final logical-state hash in CPSE JSON and
all three APSE modes. APSE compact retained 21.45 MB versus 18.59 MB for CPSE JSON
(+15.4%); index page bytes were 15.42 MB versus 12.55 MB (+22.9%). Its range p95
was 430.9 ms versus 329.8 ms, projection p95 was 3.31 ms versus 7.77 ms, projection
bytes were 110 KB versus 90 KB, and insert writes were 298 KB versus 200 KB. The
selective policy increased retained Core storage to 24.43 MB and range p95 to
614.8 ms. Thus the faster projection sample did not reduce transferred bytes, and
larger-scale storage and range targets still fail. This run used five samples and
the bounded scale workload; full per-operation data is in the artifact.

The final build and workspace typecheck passed. Focused B+Tree/APSE tests passed
(70 tests), the serial workspace suite passed (1,207 passed, 49 existing skips),
the pinned public API check passed (231 exports and members), and CPSE cross-version
checks passed on Memory, Disk and S3 SDK test transport. Documentation validation
and packed ESM, CommonJS, TypeScript, NestJS and CLI consumer checks passed. The
100K/1M and repeated multi-driver matrix, M13 evidence reuse, and full M14/M15
qualification remain open. No new DBM1/DBF1/DBP1 format was justified, and no live
AWS operation was run. Competitive and reliability gates remain open; APSE is
experimental and CPSE remains default.
