---
id: "website-faq"
title: "Frequently asked questions"
description: "Clear answers before choosing a persistence architecture."
category: "website"
audience: ["developers", "architects", "content-maintainers"]
slug: "/faq"
order: 14
packages: []
keywords: ["duraxis", "product-content"]
related: []
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
---

# Frequently asked questions

## What is Duraxis?

An open-source embedded database framework for TypeScript and Node.js, with a native transactional engine and pluggable storage.

## Do I operate a database server?

The engine runs in the application. You still provision and operate its local filesystem or object storage and application resources.

## Is ORM required?

No. Core provides direct collection/document APIs. ORM and NestJS are optional application layers.

## Can I share a Disk directory between services?

Disk provides exclusive local ownership. Use the documented S3 conditional model for cooperating shared-storage writers.

## Are aggregates performed on loaded entities?

Native aggregates execute on relational rows inside Core. Eligible covering queries avoid document GETs and entity hydration.

## Is the recorded S3 benchmark real AWS?

The aggregate archive uses an in-process SDK fixture. It supplies no AWS latency or billing claim.

## Where are support and maturity conditions documented?

See [compatibility](../docs/reference/compatibility.md), driver operations and package changelogs. Branch capabilities and published release availability are separate facts.

## What owns website design?

The separate website repository. This content defines no colors, typography, components, animations or frontend stack.
