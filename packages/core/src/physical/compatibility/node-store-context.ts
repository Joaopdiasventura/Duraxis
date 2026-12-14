import type { PhysicalStorageContext } from "../contracts/physical-storage-context.js";
import { legacyPhysicalContext } from "./legacy-physical-storage.js";

export function legacyNodeStoreContext(keys: PhysicalStorageContext): PhysicalStorageContext {
  return "physical" in keys
    ? keys
    : legacyPhysicalContext((keys as { namespace: string }).namespace);
}
