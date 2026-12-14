import { createPhysicalStorageContext } from "../composition/create-physical-storage-context.js";

export function legacyPhysicalContext(namespace?: string) {
  return createPhysicalStorageContext(namespace);
}
