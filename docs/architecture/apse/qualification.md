<p align="center">
  <img src="../../../assets/logo.svg" alt="Duraxis" width="320">
</p>

<p align="center"><strong>Your application. Your storage. Your database.</strong></p>

# APSE qualification evidence

APSE is experimental and opt-in. CPSE remains the default. The evidence below is intentionally workload-specific: it does not show universal superiority and does not meet the current performance qualification gates. The machine-readable [qualification results](qualification-results.json), raw benchmark artifacts in this directory and benchmark scripts in `scripts/` are the reproducible evidence sources. See the shared [benchmark methodology](../../performance/methodology.md) for measurement and interpretation rules.

## Conformance is not AWS qualification

The physical codec integration matrix has 24 cases: CPSE/APSE × JSON/Segmented/Binary/custom codec × Memory/Disk/S3 SDK test transport. The S3 cases use the repository's fake SDK transport. They validate the driver contract and integration path; they are not live AWS latency, reliability, pricing or operational results. No live AWS qualification is claimed.

The matrix does not replace historical admission, cross-version CPSE persistence, corruption, transaction, recovery or resource-boundary tests. See [compatibility](../../reference/compatibility.md) and the [physical storage architecture](../physical-storage-strategies.md) for persisted identity and supported reopening rules.

## Measured trade-offs

The competitive runtime observations use isolated Memory processes, identical logical workloads and matching final logical-state hashes. The 1K artifact has 30 timed iterations per mode; the 10K artifact has five. The complete artifacts include per-operation latency, CPU, bytes, requests, resource peaks and tree inventories. These sample counts are descriptive and do not establish stable tail latency.

### 1K records

| Mode           | Retained Core bytes | Index page bytes | Projection bytes / 30 | Projection requests / 30 | Projection p95 | Insert bytes / 30 |
| -------------- | ------------------: | ---------------: | --------------------: | -----------------------: | -------------: | ----------------: |
| CPSE JSON      |           4,026,392 |        3,336,433 |               440,130 |                      150 |        3.42 ms |           927,796 |
| CPSE Segmented |           5,395,923 |        3,662,510 |               511,310 |                      154 |        3.82 ms |         1,032,866 |
| APSE Compact   |           5,249,191 |        4,562,869 |               456,986 |                      120 |        2.55 ms |         1,090,322 |
| APSE Grouped   |           5,506,937 |        4,729,095 |               456,002 |                      132 |        3.69 ms |         1,092,494 |
| APSE Selective |           5,688,717 |        4,727,259 |               462,638 |                      128 |        3.97 ms |         1,097,486 |
| APSE Adaptive  |           5,247,661 |        4,561,339 |               456,986 |                      120 |        2.63 ms |         1,090,322 |

Against CPSE JSON, APSE Compact retained 30.4% more Core bytes and wrote 17.5% more bytes in this insert workload. It transferred 3.8% more projection bytes while issuing 20% fewer projection requests. Projection p95 was lower in this sample, but insert p95 was higher (15.46 ms vs 13.26 ms). These results show a trade-off, not an overall win. Source data and final-state hashes are in [the 1K Memory artifact](runtime-benchmark-competitive-1k.json).

### 10K records

| Mode           | Retained Core bytes | Index page bytes | Pages |
| -------------- | ------------------: | ---------------: | ----: |
| CPSE JSON      |            18.59 MB |         12.55 MB | 3,700 |
| CPSE Segmented |            29.62 MB |         14.07 MB | 3,701 |
| APSE Compact   |            21.44 MB |         15.41 MB | 1,657 |
| APSE Grouped   |            22.77 MB |         15.90 MB | 1,729 |
| APSE Selective |            24.44 MB |         15.90 MB | 1,729 |
| APSE Adaptive  |            21.44 MB |         15.42 MB | 1,657 |

In this bounded large-record mix, APSE Compact retained 15.4% more Core bytes and 22.9% more index page bytes than CPSE JSON. Its range p95 was 430.9 ms vs 329.8 ms and insert bytes were 298 KB vs 200 KB; projection p95 was lower (3.31 ms vs 7.77 ms), while projection bytes were higher (110 KB vs 90 KB). The 10K artifact is [runtime-m17-10k-m8.json](runtime-m17-10k-m8.json). Counts over 64 excluded reorganization because the existing maintenance query path exceeded its default working-set limit.

### Codec CPU and format costs

Single-run codec measurements report phases separately and are directional, not repeated qualification trials. For the sparse sample, DBF1 APSE Compact used 74 bytes compared with 43 bytes for CPSE JSON; APSE encode CPU was 29.01 µs/op compared with CPSE's 4.14 µs/op in the recorded after-run. Wide APSE encoding moved from 210.21 to 174.61 µs/op across the recorded optimization comparison, but remained slower than CPSE's 94.79 µs/op. APSE decode improved for some workloads and regressed for others. See [codec benchmark before](codec-benchmark-m6-before.json), [after](codec-benchmark-m6-after.json), [phase profile](codec-performance-after.json), and [runtime profile summary](runtime-profile-m6.json).

The 64-row page candidate sweep and later direct-byte page microbenchmarks show that some APSE page paths became cheaper, but the small runs do not establish workload-wide advantages. The artifacts are [page sweep](runtime-m8-pages-64.json), [codec profile counters](codec-m8-profile.json), and [direct-write profile](codec-m11-after-direct-profile.json). DBM1/DBF1/DBP1 bytes remain unchanged; the measured storage and CPU results did not justify new persisted formats.

## Limits and release verdict

- Automatic physical maintenance is opt-in and experimental. It changes only APSE
  page and record-layout policies under the selected codec; it never changes the
  engine or codec. Its bounded controller is process-local, and whole-root index
  rewrites above `maxBatchEntries` are deferred before full validation. Index
  inspection, validation and rebuilding share the configured working-memory
  budget. Automatic record rewrites require the explicit per-record
  `expectedRecordReadsPerRecord` forecast; the general `horizonOperations` value
  is not used as a record-read count. See [APSE operations](operations.md#opt-in-automatic-maintenance)
  for defaults, units, status and lifecycle controls.
- Record cost decisions use observed committed write frequency and measured codec
  time when available. When measured codec time is absent or zero, the estimate
  falls back to encoded bytes divided by 64 times the configured CPU unit cost.
  Aborted transactions are not included in committed write observations.
- The controller applies temporal decay, an improvement threshold and maintenance
  cooldowns, but it does not yet perform a post-change empirical contradiction
  check or automatically quarantine a policy whose measured outcome misses its
  estimate. That closed-loop feedback gate remains unmet.
- 100K and 1M record qualification runs, repeated cold/warm trials, and complete driver/workload comparisons are not available in this evidence set.
- The repeated 4/5 direction agreement and 10% median objective gain gate has not
  been run for automatic decisions across point, range, projection, join,
  aggregate, insert, update and mixed workloads at 1K, 10K and 100K records.
- The under-5% p95 request-instrumentation overhead gate has not been measured.
- Peak memory, allocation behavior, tree occupancy, reorganization cost and per-driver economics still need broader repeated measurements.
- The S3 SDK test transport is not live AWS. Live service behavior is outside this qualification and must not be inferred from fixture runs.
- APSE has not met retained-storage, write-amplification and cross-workload latency goals. Projection request reductions in some samples do not offset those regressions.

**Verdict: APSE remains experimental and opt-in.** Keep CPSE as the default for stable deployments. The evidence and raw inputs are retained so later runs can compare the same semantics and workloads without changing persisted bytes.

## Reproduce local evidence

### Automatic-maintenance campaign

The campaign compares CPSE JSON/Segmented, fixed APSE Compact/Grouped/Selective,
the automatic controller, and APSE observation-on/off controls. Each process seeds
deterministic narrow, wide/sparse or skewed data, collects controller evidence,
waits for automatic work to reach a terminal state, verifies integrity and the
pre/post logical hash, then times an independent evaluation phase. The evaluation
phase is paused out of controller selection. Mode order rotates deterministically
by process run; each process has a deterministic seed derived from scale and run
index. `cold` means a fresh process without explicit read priming after seed writes;
it does not clear OS or driver caches. `warm` means 128 explicit point reads after
seeding. Report both conditions separately.

The complete matrix is 1K/10K/100K records × narrow/wide-sparse/skewed data ×
point/range/projection/JOIN/aggregate/insert/update/delete/read-heavy/write-heavy/
balanced/mixed workloads × Memory/local Disk/S3 SDK fixture × cold/warm × eight
comparison modes × five independent Node processes. Each workload has 30 measured
samples per process by default. A process, not an operation, is the independent
replicate. This is a large campaign; run on a quiet host and retain every raw cell.
The S3 fixture is local SDK transport evidence and never represents live AWS.
Narrow rows use 32-byte bodies; wide/sparse rows retain sparse records plus 1%
64 KiB bodies and 1% 64-field rows; skewed rows put 99% of index keys in one hot
group. The deterministic mix ratios are 7:1 read/write for read-heavy, 1:7 for
write-heavy, 1:1 for balanced and 5:3 for mixed.

The controller uses the latency objective. For a predicted profitable change,
the summarizer computes net p95 gain as `(baseline p95 - (automatic p95 +
(observation duration + measured reorganization duration) / 1000)) / baseline p95`.
The 1,000-operation amortization horizon is recorded in each controller result.
Physical byte/request deltas, inventory/retained bytes, index/page structure,
accounted resource metrics, RSS/heap samples and CPU/throughput remain visible per
workload; they are not collapsed into the latency gate. Instrumentation overhead
is the paired p95 delta between automatic observation enabled and disabled, with
maintenance suppressed by a 4,096-sample threshold. Profiling diagnostics are off
for these timings.

Run the full campaign after building:

```bash
pnpm build
APSE_CAMPAIGN_REPETITIONS=5 APSE_CAMPAIGN_SAMPLES=30 \
  node benchmarks/qualify-apse-maintenance.mjs \
  benchmarks/results/apse-maintenance-campaign.json
node benchmarks/summarize-apse-maintenance.mjs \
  benchmarks/results/apse-maintenance-campaign.json
```

Select dimensions for a bounded diagnostic subset with `APSE_CAMPAIGN_SCALES`,
`APSE_CAMPAIGN_DISTRIBUTIONS`, `APSE_CAMPAIGN_CACHES`, `APSE_CAMPAIGN_DRIVERS`,
`APSE_CAMPAIGN_MODES`, `APSE_CAMPAIGN_REPETITIONS` and `APSE_CAMPAIGN_SAMPLES`.
Subsets are always reported as unqualified; subsets may use one process run to
bound local cost, but it is not a meaningful independent-run interval. A complete campaign needs all listed
scales, distributions, cache conditions, drivers and modes with at least five
independent runs. The summarizer validates fingerprints and metadata, records
paired per-scenario changes and 95% t intervals, counts no-ops and harmful changes,
and fails closed for missing/failed cells or logical-hash mismatches. The 95% t
intervals describe the mean paired gain across independent processes (with a
conservative small-sample critical value below 30 runs); five processes still
give wide, low-power intervals and are a minimum qualification floor, not strong
evidence for small effects.

The summarizer’s qualification gates remain: at least 4/5 prediction-direction
agreement on independently measured outcomes, at least 10% median net gain over
predicted-profitable cases after amortized observation and rewrite cost, no-op
correctness, and under 5% median p95 observation overhead. Every scenario remains
visible, so a passing aggregate gate does not erase a workload regression.

Recorded local evidence in this checkout:

- [apse-maintenance-runtime-smoke-64.json](../../../benchmarks/results/apse-maintenance-runtime-smoke-64.json)
  is one completed Linux/Memory APSE-auto smoke run at 64 records with five
  operation samples per workload. It committed a Compact-to-Grouped record
  reorganization in six background batches (379.4 ms measured maintenance method
  time), and integrity plus the logical-state hash passed. It recorded Node
  v26.13.1 on Linux x64, AMD Ryzen 5 4600G, seed `64000192`, source commit
  `3da314ce38bd31498bf537eff6d4bb65e7e796ac`, and a dirty-worktree flag; the exact
  core/runtime fingerprints are in the raw JSON. This is below the required 1K
  scale and is not independent-repetition evidence.
- [apse-maintenance-campaign-subset-2026-12-21.json](../../../benchmarks/results/apse-maintenance-campaign-subset-2026-12-21.json)
  and its [summarizer output](../../../benchmarks/results/apse-maintenance-campaign-subset-2026-12-21.summary.json)
  record an attempted 1K wide/sparse Memory warm subset. The automatic case was
  still CPU-active after six minutes and was stopped locally; the runner marked
  the whole cell failed because it only persists the combined cell after all
  modes complete. The five earlier mode log lines were not emitted as a raw cell
  artifact and are not treated as results. The summary is unqualified.

No complete 1K campaign cell, 10K/100K run, narrow/skewed distribution, cold
trial, Disk run or S3 SDK fixture run was completed. The requested five process
repetitions and 30 operation samples were not met. The full qualification gate
remains open; neither artifact establishes an APSE-versus-CPSE result.

### Other APSE evidence

Run after building the checkout. These commands do not contact AWS:

```bash
pnpm build
node benchmarks/bench-apse-codecs.mjs
node benchmarks/bench-apse-runtime.mjs
node benchmarks/summarize-apse-profile.mjs
pnpm exec vitest run packages/core/src/__test__/physical/codecs/physical-codec-combinations.spec.ts --no-file-parallelism
```

The runtime benchmark supports 1K, 10K and 100K record counts; 1M is opt-in with `APSE_RUNTIME_STRESS=1`. Preserve raw outputs and compare each workload and metric separately. Do not treat fixture transport as AWS validation or use aggregate averages to hide a regression.
