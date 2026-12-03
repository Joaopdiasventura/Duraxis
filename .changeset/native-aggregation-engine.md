---
"@duraxis/core": major
"@duraxis/orm": major
"@duraxis/nestjs": minor
---

Add native scalar, hash and ordered streaming aggregation with typed declarative expressions, raw rows, HAVING, result-alias ordering and bounded raw terminals. Plan covered primary/secondary and batched join index reads without fetching persisted documents, preserving snapshot overlays and relational cardinality. Entity counts use native aggregation and retain distinct-root semantics.

Breaking changes: raw selections use explicit aliases and dedicated raw terminals; invalid aggregate/entity, mutation, lock and cursor combinations are rejected. Query resource limits include live aggregate groups and distinct entries. Index string encoding rejects unpaired UTF-16 surrogates to prevent lossy keys. NestJS transaction repository proxies replay raw query operations and bind their terminals to the current transaction.
