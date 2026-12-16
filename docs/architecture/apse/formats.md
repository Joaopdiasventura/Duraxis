# APSE binary codec formats, V1

All integer fields are unsigned and little endian unless stated otherwise. Sizes
are in bytes. Unknown identities, versions, flags, tags, noncanonical encodings,
invalid lengths, trailing bytes and authentication failures reject. No legacy
reader or conversion is implicit. Three independently versioned families use magic
`DBM1`, `DBF1`, `DBP1` with an additional explicit `u16` version of 1. Changing any
family requires explicit admission and migration qualification before release.

## Primitives

`varuint` is shortest-form unsigned LEB128, at most eight bytes and at most
2^53−1. Overlong zero groups, unsafe arithmetic and truncation reject. A binary
string starts with an encoding byte: 0 means varuint byte count followed by strict
UTF-8 (including an initial BOM as a literal character); 1 means varuint code-unit
count followed by UTF-16LE, permitted only when an unpaired surrogate is present.
This canonical choice preserves unpaired surrogates, embedded NUL and supplementary
Unicode exactly while storing ordinary ASCII compactly. A number is a finite
little endian IEEE-754 binary64. Nonfinite doubles reject.

Logical JSON binary tags are:

| Tag | Value and payload                                                    |
| --- | -------------------------------------------------------------------- |
| 0   | null, no payload                                                     |
| 1   | false, no payload                                                    |
| 2   | true, no payload                                                     |
| 3   | number, 8 bytes                                                      |
| 4   | string                                                               |
| 5   | array: varuint count, then count encoded values                      |
| 6   | object: varuint count, sorted string keys, then corresponding values |

Object keys are strictly increasing by JS UTF-16 lexicographic order. Duplicate
keys reject. Decoding defines own properties, including `__proto__`, without
changing prototypes. Arrays are dense, without additional properties. Accessors,
proxies, cycles, symbols, undefined, bigint and non-normalized object types reject.
An allocation is bounded by both remaining input and explicit item/byte/depth
limits. Values are measured before one final output allocation; no JSON text is
constructed. Logical JSON byte accounting separately measures escaping and UTF-8
sizes without constructing JSON text.

## DBM and DBP envelope

| Offset   | Type          | Meaning                              |
| -------- | ------------- | ------------------------------------ |
| 0        | 4 ASCII bytes | family magic                         |
| 4        | u16           | family version, 1                    |
| 6        | u16           | flags, zero                          |
| 8        | u32           | total frame length                   |
| 12       | u32           | payload length, total minus 48       |
| 16       | bytes         | payload                              |
| total−32 | 32 raw bytes  | SHA-256 of all preceding frame bytes |

The checksum detects corruption; immutable object references must independently
anchor the complete-object digest in an authenticated parent before trusted use.

## DBM payload

Entity string; `u32` nonzero layout revision; `u8` additional-fields flag (0/1);
varuint historical identity count; for each identity, `u32` nonzero increasing ID
and unique nonempty field name string; varuint active field count; for each active
field, `u32` increasing historical ID, `u8` type and `u8` nullable flag (0/1).

Type IDs: string=0, number=1, boolean=2, date=3, json=4. IDs are monotonically
allocated and never reused for another name within an entity's layout lineage.
The historical table retains removed fields. The active table refers only to
historical IDs; physical order is increasing field ID. Fixed offsets are derived
deterministically by assigning 8 bytes to numbers and 1 byte to booleans. Other
fields receive consecutive variable slots. Nullability, encodings, offsets, slot
counts and total fixed size are exposed by the resolved immutable layout.

At most 4,096 identities are allowed. The next revision is derived from the prior
layout. This codec does not publish schemas or decide transaction visibility.

## DBF record

| Offset          | Type          | Meaning                                                                       |
| --------------- | ------------- | ----------------------------------------------------------------------------- |
| 0               | 4 ASCII bytes | DBF1                                                                          |
| 4               | u16           | version, 1                                                                    |
| 6               | u16           | flags, zero                                                                   |
| 8               | u32           | complete record length                                                        |
| 12              | u32           | authenticated metadata length                                                 |
| 16              | 32 bytes      | complete DBM SHA-256                                                          |
| 48              | u32           | layout revision                                                               |
| 52              | u32           | active field count                                                            |
| 56              | u32           | fixed-region size                                                             |
| 60              | u32           | variable-slot count                                                           |
| 64              | u32           | logical JSON document byte count                                              |
| 68              | bytes         | packed two-bit field states, least significant pair first                     |
| following       | entries       | one 40-byte directory entry per active field, then one additional-field entry |
| metadata length | bytes         | fixed field region                                                            |
| following       | bytes         | variable present-field payloads in active field order                         |
| following       | bytes         | additional fields as one binary JSON object                                   |

States: 0=missing, 1=null, 2=present, 3=invalid. Unused bitmap bits must be zero.
Null rejects for nonnullable fields. A directory entry is `u32` absolute offset,
`u32` length, then 32 raw SHA-256 bytes. Missing/null entries are entirely zero.
Present fixed fields refer to their exact derived layout offsets and widths.
Present variable fields cover contiguous payload bytes, without gaps or overlaps.
Absent/null fixed slots are zero-filled. The additional-field map terminates the
payload exactly, even if empty, and cannot redefine known fields.

Variable fields use the binary JSON value encoding, preserving nested JSON without
text conversion. Known field names and schema metadata are not repeated in records.
Record metadata is limited to 256 KiB and complete objects to 16 MiB. Length
arithmetic rejects overflow before accessing or allocating ranges.

A trusted record reference carries the DBM digest, complete length, metadata
length, metadata SHA-256 and complete-object SHA-256. Full decoding authenticates
the complete object and metadata and verifies logical size, every payload digest,
fixed padding and layout consistency. Selective decoding authenticates metadata
first, resolves the layout only in the supplied immutable snapshot, validates all
directory ranges, then authenticates requested fields. No full-object fetch is
needed to verify a selected field. Null comes directly from authenticated metadata.
Version/size/offset consistency of driver responses is checked separately.

## DBP payload

`u8` node type (0=leaf, 1=internal); varuint key count; for each key, varuint raw
length followed by raw ordered-key bytes; then either count values (varuint length
and raw bytes each) or count+1 child reference strings.

Key count ≤4,096; raw key length 1..1,024; raw value length 0..262,144; complete
page ≤1 MiB. Keys must strictly increase under the existing logical byte ordering.
Leaf value counts and internal child counts must match the node type. There is
no persisted hexadecimal or Base64 key/value representation; in-memory shared
node models remain unchanged. Pages are immutable and individually checksummed.
The shared algorithms receive this codec explicitly. Hard entry counts and actual
encoded byte capacity both bound page formation. There is no prefix compression.
