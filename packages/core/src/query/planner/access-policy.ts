import type { PhysicalAccess } from "./physical-plan.js";

export type AccessPolicy = "allow-scan" | "require-index";
export class IndexRequiredError extends Error {
  public constructor(
    public readonly collection: string,
    public readonly reason: string,
    public readonly predicateFields: readonly string[] = [],
  ) {
    super(
      `Indexed access required for mutation on ${collection}${predicateFields.length ? ` (${predicateFields.join(", ")})` : ""}: ${reason}`,
    );
    this.name = "IndexRequiredError";
  }
}

export function validateIndexedAccess(access: PhysicalAccess): void {
  const seen = new Set<PhysicalAccess>();

  const visit = (node: PhysicalAccess, depth: number): void => {
    if (!node || depth > 64 || seen.has(node))
      throw new Error("Invalid or cyclic indexed access plan");

    seen.add(node);

    try {
      switch (node.type) {
        case "empty":
        case "primary-lookup":
        case "primary-multi-lookup":
        case "unique-index-lookup":
        case "secondary-multi-lookup":
          break;
        case "collection-scan":
        case "secondary-index-scan":
          throw new IndexRequiredError(node.collection, `unrestricted ${node.type}`);
        case "secondary-index-range-scan":
          if (!node.prefix.length && !Object.values(node.range ?? {}).some((v) => v !== undefined))
            throw new IndexRequiredError(node.collection, "secondary index has no bounds");
          break;
        case "primary-range-scan":
          if (!Object.values(node.range).some((v) => v !== undefined))
            throw new IndexRequiredError(node.collection, "primary index has no bounds");
          break;
        case "union":
        case "intersection":
          for (const input of node.inputs) visit(input, depth + 1);
          break;
        default:
          throw new Error("Unknown indexed access operator");
      }
    } finally {
      seen.delete(node);
    }
  };

  visit(access, 0);
}
