---
id: "reference-metadata"
title: "Portable content metadata"
description: "Keep website content reproducible without coupling to a renderer."
category: "reference"
audience: ["developers", "architects"]
slug: "/docs/reference/metadata"
order: 3
packages: ["@duraxis/core"]
keywords: ["duraxis", "reference"]
related: ["reference-compatibility", "reference-errors"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "api-reference"
visibility: "public"
navigationGroup: "reference"
prerequisites: []
nextSteps: []
---

# Portable content metadata

Current canonical documentation uses YAML frontmatter with required id, title, description, category, audience, slug, order, packages, keywords, related, baseline, status, documentType, visibility, navigationGroup, prerequisites and nextSteps. IDs and public slugs are unique. order is stable within a category; related contains document IDs. Packages must match workspace names, including independently versioned metadata in the manifest. status is current for this baseline, not a claim of npm publication.

The [JSON schema](../../website-context/metadata.schema.json) defines the portable shape; the repository validator also checks cross-file references, source paths and evidence calculations. The content manifest is generated from these frontmatter records, while navigation and sitemap use IDs and version-independent slugs. Legacy detailed specifications and historical reports stay reachable by their existing file URLs; they are indexed as legacy/reference evidence rather than silently rewritten into current marketing.

Edit Markdown frontmatter, run `pnpm docs:catalog`, and commit the resulting JSON/catalog changes. A separate website fetches a pinned revision at build time and renders its own UI. See the [integration contract](../../website-context/integration-contract.md).

## Maintenance commands

- Edit canonical Markdown or `capabilities.json`, then run `pnpm docs:catalog` and format the derived files.
- After application API changes, build once, run `pnpm docs:api`, then `pnpm docs:catalog`. API source fingerprints make unreviewed reference drift explicit.
- For complete example changes, run `pnpm validate:docs:examples --record` after formatting. The record hashes the exact TypeScript examples and complete README blocks that compiled and ran. Ordinary Markdown prose changes do not invalidate it.
- `pnpm validate:docs` verifies links, schemas, IDs/slugs, catalogs, source fingerprints, example records and benchmark calculations without building packages. Changed example/record files receive normal comprehensive CI; the existing Linux validation job executes the examples after its single build.

Baseline package records are read from the pinned documentation commit, so a Changesets version-only PR does not imply that all documentation examples or packages changed together. Update the baseline deliberately when refreshing branch capabilities. The producer validators use the repository and its locked TypeScript/YAML tools; a website consumer uses the portable data/schema from its pinned content set and does not need a running Duraxis engine or GitHub at runtime.
