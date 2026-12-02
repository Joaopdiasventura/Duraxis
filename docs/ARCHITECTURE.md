# Engine and storage architecture

This document describes the current implementation. Public API examples and driver options remain in the package READMEs. Duraxis is pre-1.0; format and API compatibility across minor releases is not promised.

## Storage contract and publication

A driver supplies versioned object reads, conditional puts and deletes, and prefix listing. Core requires the `boundedReads` capability. Optional iteration, ownership verification, closing, and metrics are described in [the interface](../packages/storage/src/contracts/storage-driver.interface.ts). Conditional versions must represent the actual object's current version; drivers and all cooperating writers must obey the same conditional semantics. Checksums detect corruption but do not authenticate a writer.

```mermaid
sequenceDiagram
  participant T as Transaction
  participant S as Storage
  T->>S: Read control head and snapshot roots
  T->>T: Stage changes and validate dependencies
  T->>S: Write immutable documents, tree nodes and commit record
  T->>S: Conditional put of control head
  alt CAS succeeds
    S-->>T: Published atomically
  else CAS rejected
    T->>T: Validate against latest generation and retry if compatible
  else response lost
    T-->>T: Outcome unknown; reconcile before retrying business action
  end
```

The head is the atomic publication point. A failed attempt may leave unreferenced immutable objects. Known contention permits bounded preparation retries without rerunning the callback. Changes can rebase only after dependency validation; conflicts are surfaced. A lost publication response can mean the commit succeeded: use commit-status/outcome APIs and application-level idempotency rather than assuming rollback. Commit history status may remain unknown, especially after history maintenance. See [distributed concurrency](distributed-concurrency.md) for ownership, fencing, predicate dependencies, clock assumptions and reconciliation.

## Indexes, queries and transactions

Documents and primary/secondary index roots are committed together. The B+ tree stores immutable nodes; mutations produce replacement paths, including split/merge handling, and validation checks structural invariants. Secondary indexes are maintained with document changes and can be checked by the integrity tools. The rule-based query planner selects available access paths; the compiler and executor apply predicates, sorting, projection, pagination and budgets. See the Core package for the supported query API and [document validation](document-validation.md) for JSON and schema constraints.

Transactions read a captured snapshot and see their own staged writes. Optimistic transactions are the default; conflict checks cover observed dependencies and writes, with conservative conflicts for predicates. Do not assume unrestricted serializability, range locks, or that an arbitrary external side effect is rolled back. Pessimistic record ownership uses leases and fencing, not general predicate locks. Schema changes and foreign-key effects are validated during commit. The ORM maps decorated entities and relations onto Core; NestJS supplies injected repositories and transaction context. Their setup and lifetime rules are in their package READMEs.

## Recovery and maintenance

Core commit records link published generations and support history verification and commit-status lookup. This is distinct from the disk driver's physical checksummed journal (write-ahead log), which recovers local storage operations on open. Recovery cannot prove a timed-out remote write failed. Checkpoints and reachability-based garbage collection require appropriate exclusive ownership; destructive shared-storage GC is unsupported because remote snapshot reachability is not established. See [production hardening](PRODUCTION-HARDENING.md).

## Driver boundaries

| Driver | Consistency and durability boundary                                     | Failure and trust limitations                                                                                                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Memory | Conditional operations on one driver instance; volatile.                | Process loss loses all data; independent instances do not share state. No persistence or cross-process coordination.                                                                                                                                                       |
| Disk   | Exclusive directory owner; immutable payloads and checksummed journal.  | No multi-host coordination. Filesystem and directory-sync support affect crash durability; consult `durability`. Manual recovery requires verifying exclusive access; supported Linux dead-process recovery is opt-in.                                                     |
| S3     | Conditional object writes publish shared state for cooperating clients. | Requires actual provider conditional semantics and appropriate read/write permissions. Network timeouts can leave unknown outcomes. Arbitrary object writers are trusted; compatible endpoints are not automatically equivalent to AWS. Shared destructive GC is disabled. |

Durability of a committed transaction depends on successful publication and the underlying driver's persistence guarantees. No driver provides authorization for an untrusted client with arbitrary access to its underlying objects.
