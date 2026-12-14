import { storageNamespace } from "../../security/storage-namespace.js";
import { classicReferences } from "../strategies/classic/references/reference-storage.js";
import { createClassicRecords } from "../strategies/classic/records/record-storage.js";
import { classicIndexes } from "../strategies/classic/indexes/index-storage.js";
import { createClassicMetadata } from "../strategies/classic/metadata/metadata-storage.js";
import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";

export function createPhysicalStorageContext(namespace?: string): PhysicalStorageContext {
  const scope = storageNamespace(namespace),
    references = classicReferences(scope.namespace);

  const physical = Object.freeze({
    id: "classic-v1",
    references,
    records: createClassicRecords(references),
    indexes: classicIndexes,
    metadata: createClassicMetadata(references),
  });

  return Object.freeze({
    ...scope,
    manifestKey: references.manifestKey,
    statisticsKey: references.statisticsKey,
    objectPrefix: references.objectPrefix,
    commitPrefix: references.commitPrefix,
    indexNodePrefix: references.indexNodePrefix,
    physical,
  });
}
