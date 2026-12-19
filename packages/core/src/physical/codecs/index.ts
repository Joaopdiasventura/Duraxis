export { JSONCodec } from "./json/json-codec.js";
export { SegmentedCodec } from "./segmented/segmented-codec.js";
export { BinaryCodec } from "./binary/binary-codec.js";

export type {
  PhysicalCodec,
  PhysicalCodecConstructor,
  RecordCodec,
  RecordCodecCapabilities,
  RecordEncodingDescriptor,
  RecordEncodingRepresentation,
  RecordReadRepresentation,
  ObjectReferenceDescriptor,
  IndexNodeReferenceDescriptor,
  CommitReferenceDescriptor,
  IndexPageCodec,
  IndexPagePolicy,
  RecordFieldRange,
  RecordProjection,
  RecordProjectionRead,
  MetadataCodec,
  ReferenceCodec,
  LayoutCodec,
} from "../contracts/physical-codec.js";
