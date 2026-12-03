import type { QueryContext } from "../../context/query-context.js";
import type { PhysicalAccess } from "../../planner/physical-plan.js";
import { IndexRequiredError } from "../../planner/access-policy.js";
import type { QueryRow } from "../predicate.js";
import type { QueryOperator } from "./operators.js";
import { encodeScalar } from "../../../indexes/index-key.js";

export class IndexOnlyAccess implements QueryOperator {
  public readonly name = "IndexOnlyAccess";
  public readonly ordering;

  public constructor(
    readonly access: PhysicalAccess,
    readonly fallback: QueryOperator,
    readonly requireIndex: boolean,
  ) {
    this.ordering = fallback.ordering;
  }

  public async *execute(context: QueryContext): AsyncIterable<QueryRow> {
    const access = this.access;

    if ("index" in access && !context.capturedIndexAvailable(access.collection)) {
      if (this.requireIndex)
        throw new IndexRequiredError(
          access.collection,
          "covering index is not in the captured schema",
          "aggregation",
        );

      yield* this.fallback.execute(context);
      return;
    }

    switch (access.type) {
      case "collection-scan":
        yield* context.scanPrimaryEntries(access.collection);
        break;

      case "primary-lookup":
        yield* context.scanPrimaryEntries(access.collection, undefined, [access.id]);
        break;

      case "primary-multi-lookup":
        yield* context.scanPrimaryEntries(access.collection, undefined, access.ids);
        break;

      case "primary-range-scan":
        yield* context.scanPrimaryEntries(access.collection, access.range);
        break;

      case "secondary-index-scan":
        yield* context.scanIndexEntries(access.collection, access.index, {
          direction: access.direction,
        });
        break;

      case "secondary-index-range-scan":
        yield* context.scanIndexEntries(access.collection, access.index, {
          prefix: access.prefix,
          range: access.range,
          direction: access.direction,
        });
        break;

      case "unique-index-lookup":
        yield* context.scanIndexEntries(access.collection, access.index, { eq: access.values });
        break;

      case "secondary-multi-lookup":
        {
          const seen = new Set<string>(),
            memory = context.resources.reserve({});

          let bytes = 0;

          try {
            for (const value of access.values) {
              context.assertActive();

              const key = Buffer.from(encodeScalar(value)).toString("hex");

              if (seen.has(key)) continue;

              bytes += key.length * 2 + 64;

              memory.resize({ workingBytes: bytes });
              seen.add(key);

              yield* context.scanIndexEntries(access.collection, access.index, {
                prefix: [...access.prefix, value],
              });
            }
          } finally {
            memory.release();
          }
        }

        break;
      default:
        throw new Error("Unsupported index-only access");
    }
  }
}
