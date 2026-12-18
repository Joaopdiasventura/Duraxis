import type { DuraxisDatabaseOptions } from "../../database/duraxis-database.js";
import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";
import { createClassicEngine } from "../strategies/classic/classic-engine.js";
import { createAdaptiveEngine } from "../strategies/adaptive/adaptive-engine.js";
import type { ResourceScope } from "../../resources/resource-manager.js";

export function createPhysicalStorage(
  options: Pick<
    DuraxisDatabaseOptions,
    "namespace" | "recordFormat" | "physicalStorage" | "optimizer"
  > &
    Partial<Pick<DuraxisDatabaseOptions, "storage">>,
  resources?: ResourceScope,
): PhysicalStorageContext {
  if (options.physicalStorage?.strategy === "adaptive") {
    if (options.recordFormat !== undefined)
      throw new TypeError("APSE cannot use classic recordFormat");

    if (!options.storage) throw new Error("APSE requires an explicit storage context");

    return createAdaptiveEngine(
      { ...options, storage: options.storage, physicalStorage: options.physicalStorage },
      resources,
    );
  }

  if (options.physicalStorage && options.physicalStorage.strategy !== "classic")
    throw new TypeError("Invalid physical storage strategy");

  return createClassicEngine({ namespace: options.namespace, recordFormat: options.recordFormat });
}
