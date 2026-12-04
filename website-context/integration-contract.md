---
id: "website-integration-contract"
title: "Cross-repository content contract"
description: "Consume pinned Markdown and JSON during the website build."
category: "website"
audience: ["developers", "architects", "content-maintainers"]
slug: "/website-context/integration-contract"
order: 17
packages: []
keywords: ["duraxis", "product-content"]
related: []
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "website-internal"
visibility: "internal"
navigationGroup: "website"
prerequisites: []
nextSteps: []
---

# Cross-repository content contract

The Duraxis repository owns technical documentation, product knowledge, verified capability definitions, messaging, performance evidence and semantic organization. The website repository owns implementation, visual identity, externally supplied assets, design system, components, responsive behavior, rendering, search, animation and deployment. This contract selects no frontend stack.

Fetch a pinned Git commit or release tag into a build workspace, or consume a versioned content artifact containing the same files. Validate the baseline and metadata schema before rendering. Resolve document IDs through content-manifest.json, route through unique slugs, and use navigation.json/sitemap.json for semantic ordering. Bundle needed Markdown and JSON into the website artifact; deployed pages must not depend at runtime on GitHub availability.

JSON files carry schemaVersion and baseline. Canonical documents carry YAML frontmatter; related references use IDs, package references use exact workspace names, and capabilities carry source/docs paths. Package versions are independently recorded. Implementation status describes this branch baseline; published availability requires changelog/registry evidence and must not be inferred from a branch manifest.

Preserve relative source references when copying the content set, or resolve them against the pinned source revision during the build. Legacy specifications and historical evidence are indexed separately; removed GitHub blob paths do not automatically redirect. Use document-redirects.json for old-to-new paths and immutable historical links. Public slugs are version-independent unless a future versioned content set explicitly changes them. Treat changed IDs/slugs as a content migration requiring redirect review.

Semantic asset IDs resolve to assets supplied by the website repository. Missing assets must not block text access or turn into invented technical illustrations. Do not duplicate or hand-edit derived capability tables/evidence calculations. Run repository validators after edits, then pin the reviewed revision in the consumer. The synchronization pipeline is intentionally outside this task.

Homepage copy is in `homepage.md`; `homepage-sections.json` owns stable section identifiers, capability references and semantic assets. The website consumer associates section titles with that metadata during its build. The content-manifest, sitemap and navigation use schema version 2: documentType, visibility, navigationGroup, prerequisites and nextSteps distinguish audience and learning paths. Public pages and internal authoring context have separate visibility.
