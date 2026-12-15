import type { DuraxisDatabaseOptions } from "../../database/duraxis-database.js";
import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";
import { createClassicEngine } from "../strategies/classic/classic-engine.js";

export function createPhysicalStorage(
  options: Pick<DuraxisDatabaseOptions, "namespace" | "recordFormat">,
): PhysicalStorageContext {
  return createClassicEngine({ namespace: options.namespace, recordFormat: options.recordFormat });
}
