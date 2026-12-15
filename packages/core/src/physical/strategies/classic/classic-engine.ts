import type { DuraxisDatabaseOptions } from "../../../database/duraxis-database.js";
import { storageNamespace } from "../../../security/storage-namespace.js";
import { classicReferences } from "./references/reference-storage.js";
import { createClassicRecords } from "./records/record-storage.js";
import { classicIndexes } from "./indexes/index-storage.js";
import { createClassicMetadata } from "./metadata/metadata-storage.js";
import type { PhysicalStorageContext } from "../../contracts/physical-storage-context.js";

export function createClassicEngine(
  options: Pick<DuraxisDatabaseOptions, "namespace" | "recordFormat">,
): PhysicalStorageContext {
  const scope = storageNamespace(options.namespace),
    references = classicReferences(scope.namespace);

  const physical = Object.freeze({
    id: "classic-v1",
    references,
    records: createClassicRecords(references, options.recordFormat),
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
