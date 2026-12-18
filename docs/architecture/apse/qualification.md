<p align="center">
  <img src="../../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# APSE qualification and measurements

APSE remains experimental. Implementation gates are listed in the
[milestone checklist](README.md#milestone-checklist). Passing checks below does
not imply production qualification or real S3 evidence.

[Qualification results](qualification-results.json) record the measured build,
validation commands, driver classifications and remaining limits. The final serial
workspace run passed 1,196 tests across 119 files; 56 existing tests across two
files remain skipped. The focused integrated query/reorganization checks passed
12 tests, including rejection of corrupted grouped/selective ranges and preservation
of generated creation/update timestamps during physical conversion. Builds,
workspace type checks, 231 baseline declaration exports, cross-version CPSE checks,
published-runtime admission and documentation validation passed. Eleven executable
examples and twelve README example blocks also passed.
Final package validation inspected nine tarballs and passed external ESM,
CommonJS, TypeScript, NestJS lifecycle and CLI migration/setup consumers without
publishing.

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
