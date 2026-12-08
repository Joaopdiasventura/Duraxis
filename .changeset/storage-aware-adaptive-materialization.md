---
"@duraxis/core": major
"@duraxis/storage": minor
"@duraxis/storage-memory": minor
"@duraxis/storage-disk": minor
"@duraxis/storage-s3": minor
---

Introduce storage-aware cost-based query optimization with adaptive physical materialization.
Support entity index-only access, combined index/field retrieval, authenticated native ranges,
bounded directory reuse and automatic full/selective economic comparisons. Resolve official
driver profiles automatically and retain Rule-Based access as the default and deterministic
fallback. Expand cost-based ranking to cursors, existing batched joins, pending document changes
and mandatory indexed-access policies without introducing new join algorithms.

Add collection-aware statistics drift, weighted bounded sampling, controlled idle refresh,
versioned non-sensitive advisory persistence, execution counters and EXPLAIN cost alternatives.
Existing ORM, NestJS and shared configuration entry points inherit these database options.
Complete entity relationship bindings and partial-entity save semantics remain intact.

**Core format compatibility requires a major release.** Default JSON namespaces remain V1.
Explicit `recordFormat: "segmented"` admits manifest V2 and new immutable segmented records;
new Core reads existing V1 JSON records and mixed snapshots. Admission remains V2 for subsequent
writers. Older V1-only Core rejects admitted namespaces. Upgrade all readers, writers and
administrative tools before admission. `convertRecords()` provides bounded resumable batches
without changing values or generated timestamps. Downgrade requires logical reconstruction
into a fresh V1 namespace or a verified pre-admission backup; no in-place version edit or
destructive automatic migration is supported. Disk/S3 physical envelopes remain V1.

Storage range capabilities are optional. Third-party drivers continue to use complete reads.
Strict physical projection remains unavailable. S3 qualification uses a local SDK fixture and
explicit simulations; no live AWS latency, billing or new topology guarantee is claimed.
