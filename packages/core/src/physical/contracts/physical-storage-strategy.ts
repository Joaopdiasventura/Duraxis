import type { RecordStorageStrategy } from "./record-storage-strategy.js";
import type { IndexStorageStrategy } from "./index-storage-strategy.js";
import type { MetadataStorageStrategy } from "./metadata-storage-strategy.js";
import type { PhysicalReferenceStrategy } from "./physical-reference-strategy.js";

export interface PhysicalStorageStrategy {
  readonly id: string;
  readonly records: RecordStorageStrategy;
  readonly indexes: IndexStorageStrategy;
  readonly metadata: MetadataStorageStrategy;
  readonly references: PhysicalReferenceStrategy;
}
