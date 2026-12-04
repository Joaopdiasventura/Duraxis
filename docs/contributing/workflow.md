---
id: "contributing-workflow"
title: "Contribute to Duraxis"
description: "Make changes reproducible across packages, drivers and documentation."
category: "contributing"
audience: ["developers", "architects"]
slug: "/docs/contributing/workflow"
order: 1
packages: ["@duraxis/core"]
keywords: ["duraxis", "contributing"]
related: ["contributing-readme"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "contributor"
visibility: "public"
navigationGroup: "contributing"
prerequisites: []
nextSteps: []
---

# Contribute to Duraxis

Use the runtime in .node-version and the declared pnpm version. Run frozen install, build once, typecheck:only, the relevant tests and package checks. CI preserves complete Linux functionality, platform-sensitive Windows validation and independent security/quality checks; extended/prepublication validation adds full Windows and external package consumption.

For documentation, verify APIs and examples against the intended baseline. Change canonical guidance rather than adding another independent technical explanation. Keep historical evidence immutable and qualify measurements. Run validate:docs, validate:docs:examples and format:check. Runtime changes that alter public exports or signatures also require regenerating the API reference after a build. Do not link permanent docs to consumable Changesets entries. [CI operations](ci-cd.md) and [releasing](releasing.md) contain maintainer procedures.
