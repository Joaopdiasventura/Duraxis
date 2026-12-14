import { classicMetadata } from "./classic-metadata-storage.js";
import { classicReferences } from "./classic-reference-storage.js";
import { classicRecords } from "./classic-record-storage.js";
import { classicIndexes } from "./classic-index-storage.js";
import type { StorageKeyManager } from "../security/storage-key-manager.js";
import type { PhysicalStorageStrategy } from "./physical-storage-strategy.js";

export function createPhysicalStorageStrategy(
  references: StorageKeyManager,
): PhysicalStorageStrategy {
  return Object.freeze({
    id: "classic-v1",
    records: classicRecords,
    indexes: classicIndexes,
    metadata: classicMetadata,
    references: classicReferences(references),
  });
}
