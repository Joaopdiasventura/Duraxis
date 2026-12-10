---
"@duraxis/storage-s3": minor
---

Add explicit `ownership: "exclusive" | "shared"` configuration, preserving exclusive ownership by default and retaining `experimentalMultiRuntime` as a deprecated alias. Shared namespaces use the existing persistent admission marker and reopen after forced termination without exclusive ownership recovery. Preserve conditional publication, transaction fencing, unknown-outcome reconciliation, persistence formats and exclusive namespace recovery. Concurrent shared writers remain experimental and destructive shared-storage garbage collection remains unsupported.
