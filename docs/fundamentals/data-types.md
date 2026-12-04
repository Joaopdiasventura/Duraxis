---
id: "fundamentals-data-types"
title: "Data types"
description: "Represent domain values with explicit scalar and JSON semantics."
category: "fundamentals"
audience: ["developers", "architects"]
slug: "/docs/fundamentals/data-types"
order: 6
packages: ["@duraxis/core"]
keywords: ["duraxis", "fundamentals"]
related: ["fundamentals-configuration", "fundamentals-connections"]
baseline: "3d5f579df38c349682d99aff12e7e3a028be11bf"
status: "current"
documentType: "concept"
visibility: "public"
navigationGroup: "fundamentals"
prerequisites: []
nextSteps: []
---

# Data types

| Type    | Representation and constraints                                                |
| ------- | ----------------------------------------------------------------------------- |
| string  | Unicode text; inclusive code-point length limits                              |
| number  | Finite IEEE-754 value; optional min/max/integer validation                    |
| boolean | true or false                                                                 |
| date    | Date input or supported canonical date encoding; schema-aware comparison      |
| json    | Standard JSON scalars, arrays and objects; whole-column retrieval/replacement |

Primary keys support string, safe integer number and Date. JSON is not an index, primary/foreign key, sorting field, scalar comparison operand or relational projection/aggregate argument. JSON null/missing predicates remain available. Cycles, unsafe object keys and serialization hooks are rejected. Missing and explicit null differ in filtering and index membership; grouping normalizes both to null. See [validation](../orm/validation.md).
