---
"@duraxis/core": minor
---

Add an opt-in experimental cost-based/shadow planner over existing operators, shared database
and transaction configuration, bounded explicit in-memory statistics analysis, configurable
relative storage cost profiles, planning budgets and explain diagnostics. Keep Rule-Based
planning as the default and preserve protected/mutation/overlay fallbacks. Retain exact
supplied aggregate-plan validation against freshly reconstructed eligible plans.

Fix sparse secondary-index enumeration for entity ordering and compound-prefix access so
matching records with missing trailing fields cannot be omitted. ORM/Query Builder APIs,
storage contracts and stable V1 persisted formats remain unchanged. Physical field reads,
segmented records and strict/adaptive physical projection are not implemented in this rollout.
