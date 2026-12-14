// Historical public helpers and domain exports.
export * from "./collection-schema-model.js";
import type { DocumentRecord } from "./collection-schema.js";
import { decodeLegacyDocument } from "../physical/compatibility/record-codecs.js";
export function decodeDocument(bytes: Uint8Array, maxBytes = Infinity): DocumentRecord {
  return decodeLegacyDocument(bytes, maxBytes);
}
