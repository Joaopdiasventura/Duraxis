# Aggregation measurements - 2026-12-02

These are local implementation measurements on Windows 11, Node 24.21.0, Intel Core 5 120U and a dirty working tree based on `c671c6482a42faf7b8dd27f576451e26ab16e1e9`. They establish correctness and observed I/O differences for these datasets, not production capacity or S3 latency/cost predictions. A larger aggregation benchmark and some validation work ran concurrently: timing and sampled process-memory results are provisional. Storage counts and result comparisons remain useful.

## Reproduction and artifacts

Build with `pnpm build`, then use `node benchmarks/run.mjs aggregations`. The benchmark checks result equality for each strategy and asserts no persisted-document fetches in fully covered runs. All strategies use the same planned source bounds; document-producing strategies fetch documents while covered execution decodes the index. Datasets use a required composite index on contiguous numeric cohorts and values. Scalar COUNT/SUM and grouped COUNT/SUM are measured separately; scalar aggregation is inapplicable to the grouped workload. Hash/stream operators are forced for differential comparison even when the planner would choose another strategy.

- [Final 1K memory matrix](../benchmarks/results/aggregation-memory-final/2026-12-02t19-01-42-293z-1696.json): cardinalities 10/1000, payloads 0/1024 bytes, requested selectivities 1/0.01, one warmup and three measurements per case. Exit 0; all strategies agreed.
- [100K/1M memory measurements](../benchmarks/results/aggregation-memory-large/2026-12-02t18-30-07-621z-2448.json): cardinality 1000, payload 0, requested selectivities 1/0.01, no warmup and one measurement per case. Exit 0; all strategies agreed, with zero persisted documents fetched in covered cases. This run started before subsequent hardening and stream-operator optimization; its timings describe that implementation snapshot.
- [100K measurements after stream optimization](../benchmarks/results/aggregation-memory-optimized/2026-12-02t19-19-37-304z-17152.json): cardinality 1000, payload 0, requested selectivities 1/0.01, no warmup and one measurement per case. Exit 0; all strategies agreed. The recorded Core build hash matches the optimized operator investigation. Validation work ran concurrently, so this is still not an isolated capacity run.
- [1K disk matrix](../benchmarks/results/aggregation-disk/2026-12-02t19-03-29-325z-10700.json): cardinality 10, payload 0, requested selectivities 1/0.01, no warmup and one measurement per case. Exit 0; all strategies agreed.
- [Earlier exploratory memory run](../benchmarks/results/aggregation-memory-small/2026-12-02t18-26-11-823z-712.json): retained as historical evidence. It used interleaved cohorts and a different manual source; do not compare its timings directly with the final run.
- [Existing mutation workload smoke run](../benchmarks/results/aggregation-regression-smoke/2026-12-02t19-05-44-018z-31548.json): 100 records, two repetitions, 26 cases, zero failures and exit 0. This exercises existing query selection and mutation paths but lacks an isolated before-change baseline, so it cannot establish absence of performance regressions.

PowerShell settings for the final memory matrix:

```powershell
$env:BENCH_SIZES = '1000'
$env:BENCH_CARDINALITIES = '10,1000'
$env:BENCH_DOCUMENT_BYTES = '0,1024'
$env:BENCH_SELECTIVITIES = '1,0.01'
$env:BENCH_REPEATS = '3'
$env:BENCH_WARMUP = '1'
$env:BENCH_DRIVER = 'memory'
node benchmarks/run.mjs aggregations
```

The runner records settings, machine metadata, stdout/stderr and exit status. Workload records include latency percentiles, throughput, CPU user/system time, 5ms-sampled peak heap/RSS, logical storage reads/bytes, examined index entries, persisted documents fetched and time to first result. Peak process memory includes retained dataset and runtime heap, not just operator state. Very short operations may finish between samples. Three measurements do not establish a stable tail distribution; disk's single sample has identical percentiles by definition. Query page caches start empty; OS/provider caches are uncontrolled.

## Observed examples

The following unselective cases use 1,000 records, 10 groups and no extra payload. Times are milliseconds; read counts are per query and stable across these cases.

| Driver | Workload | Strategy          |      p50 |      p95 | Storage reads | Documents fetched |
| ------ | -------- | ----------------- | -------: | -------: | ------------: | ----------------: |
| Memory | Scalar   | Manual JavaScript |   116.27 |   145.18 |         1,129 |             1,000 |
| Memory | Scalar   | ScalarAggregate   |   146.05 |   149.95 |         1,129 |             1,000 |
| Memory | Scalar   | HashAggregate     |   199.71 |   210.22 |         1,129 |             1,000 |
| Memory | Scalar   | StreamAggregate   |   110.40 |   125.22 |         1,129 |             1,000 |
| Memory | Scalar   | Index-only        |    51.03 |    65.09 |            63 |                 0 |
| Memory | Grouped  | Manual JavaScript |   102.09 |   106.29 |         1,129 |             1,000 |
| Memory | Grouped  | HashAggregate     |   118.29 |   209.58 |         1,129 |             1,000 |
| Memory | Grouped  | StreamAggregate   |   105.85 |   121.71 |         1,129 |             1,000 |
| Memory | Grouped  | Index-only        |    43.57 |    51.90 |            63 |                 0 |
| Disk   | Grouped  | Manual JavaScript | 4,854.49 | 4,854.49 |         1,129 |             1,000 |
| Disk   | Grouped  | HashAggregate     | 3,754.57 | 3,754.57 |         1,129 |             1,000 |
| Disk   | Grouped  | StreamAggregate   | 3,759.07 | 3,759.07 |         1,129 |             1,000 |
| Disk   | Grouped  | Index-only        |   280.13 |   280.13 |            63 |                 0 |

The memory scalar covered path transferred 120,933 bytes versus 443,974 for document paths; disk grouped covered transferred 146,258 versus 889,830 bytes. These are driver-observed returned bytes, including driver-specific metadata, not S3 billed bandwidth. Every strategy examined 1,000 entries in these unselective examples. With 10 cohorts, requested selectivity 0.01 rounds up to one cohort and therefore actually selects 100 records (10%); inspect `inputRows`, not just the requested fraction.

Streaming grouped results can arrive before the full scan completes: the first measured memory stream sample emitted its first result at 7.01ms versus manual's 106.28ms. The index-only sample emitted at 12.48ms. These are individual samples, not medians; compare the raw records for all samples.

Native document-producing scalar/hash paths are slower than manual JavaScript in several memory cases. Native operators validate values, encode group/distinct identities, enforce cancellation and account for accumulator memory; manual accumulation uses only coarse group accounting. Forcing hash on scalar input adds unnecessary key/group overhead. The planner chooses scalar for ungrouped aggregation and ordered streaming where proven, avoiding those forced-strategy costs. No blanket speedup is claimed. The reliable improvement demonstrated here is fewer persisted reads and transferred bytes for fully covered paths; production latency requires an isolated, repeated deployment-specific run.

## Verification limits and trade-offs

The 100K dataset took 323,341ms to seed; the 1M dataset took 1,562,910ms. The combined process ran for 2,752,333ms. Large seeding uses ordinary transactional indexed inserts and immutable historical pages, so setup dominates runtime and memory; it is timed separately. No precomputed counters or redundant persisted aggregate data are introduced.

At 1M records, document paths read 1,115,790 objects and 443,201,188 bytes; covered paths read 49,386 objects and 117,916,641 bytes with zero document fetches. The grouped index-only sample took 32,923ms and emitted its first group after 75.45ms. Document-producing stream took 158,402ms versus manual JavaScript's 45,427ms. These single, contended observations showed a regression requiring investigation; they do not establish a repeatable latency ratio.

The investigation found avoidable stream work: two operand extractions, canonical key encoding and binary ordering comparisons on every row, including repeated keys. Stream aggregation now extracts grouping keys once, compares equal/numeric/date keys directly and encodes only newly opened groups. UTF-8 index ordering remains the fallback for different strings. An isolated [1M-row operator CPU investigation](../benchmarks/results/aggregation-operator-investigation.json) measured a median of 3,462ms before versus 415ms after over five samples, with equal counts and sums. This synthetic source deliberately excludes persisted I/O and does not prove the same improvement for whole database queries. Both build hashes are recorded; the before build was an uncommitted local snapshot, not a published baseline. Reproduce current operator measurements with `node benchmarks/run.mjs aggregation-operators`; `BASELINE_CORE_PATH` can supply another built Core module for comparison.

Repeated 100K/1M trials across additional payload sizes/cardinalities, live S3 timing/request counts, isolated before/after query and mutation performance comparisons, and representative production tail distributions remain unverified.

The fresh 100K full database run measured grouped manual/hash/stream/index-only at 11,992/12,702/13,164/5,336ms. Stream emitted the first group at 17.40ms; covered stream at 8.98ms. Covered execution read 6,054 objects and fetched zero documents versus 112,692 reads and 100,000 document fetches for the other paths. The 1% cases examined 1,000 entries and fetched 1,000 documents on document paths, versus zero documents and 65 reads when covered. This run shows the optimized pipeline operating end to end with comparable document-path timings and earlier streaming output; it does not remeasure the 1M database workload or establish a statistically significant before/after latency improvement.

Correctness tests cover Memory, reopened Disk and simulated S3, including pending transaction changes and zero document fetches for covered plans. Live S3 tests and benchmarks need explicit credentials and opt-in; simulated S3 is not evidence of AWS latency, HTTP retry amplification or monetary cost.

Hash groups, distinct sets and raw sorting have explicit memory limits rather than spill. Stream aggregation reduces live group state, while a single high-cardinality distinct group can still hit its bound. Optional index components require population proof, sometimes forcing document access. These are deliberate correctness and resource trade-offs, documented in [aggregation semantics](aggregations.md).
