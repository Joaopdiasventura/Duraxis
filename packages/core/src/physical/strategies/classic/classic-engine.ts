import { storageNamespace } from "../../../security/storage-namespace.js";
import { classicReferences } from "./references/reference-storage.js";
import { createClassicRecords } from "./records/record-storage.js";
import { createClassicIndexes } from "./indexes/index-storage.js";
import { createClassicMetadata } from "./metadata/metadata-storage.js";
import type { PhysicalStorageContext } from "../../contracts/physical-storage-context.js";
import type { PhysicalCodec } from "../../contracts/physical-codec.js";

export interface ClassicEngineOptions {
  readonly namespace?: string;
}

export function createClassicEngine(
  options: ClassicEngineOptions,
  codec: PhysicalCodec,
): PhysicalStorageContext {
  const scope = storageNamespace(options.namespace),
    references = classicReferences(scope.namespace, codec.references);

  const physical = Object.freeze({
    id: "classic-v1",
    codec,
    references,
    records: createClassicRecords(references, codec),
    indexes: createClassicIndexes(codec.pages),
    metadata: createClassicMetadata(references, codec.metadata),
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
