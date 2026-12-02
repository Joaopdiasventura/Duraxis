import {
  fieldDefinition,
  isValidSchemaName,
  type CollectionDefinition,
  type FieldDefinition,
} from "../../catalog/collection-schema.js";
import type { LogicalQuery, QueryPredicate } from "../model/query.js";

export const safeResultAlias = (alias: string): boolean =>
  isValidSchemaName(alias) && !["constructor", "prototype", "__proto__"].includes(alias);

export function aggregationSchema(
  query: LogicalQuery,
  schema: CollectionDefinition,
): CollectionDefinition {
  const aggregation = query.aggregation;

  if (!aggregation) return schema;

  if (
    query.lock ||
    query.cursor ||
    query.projection ||
    (query.resultMode && query.resultMode !== "rows")
  )
    throw new Error(
      "Raw aggregation cannot lock, hydrate roots, project entities or paginate with cursors",
    );

  if (
    !Array.isArray(aggregation.select) ||
    !aggregation.select.length ||
    aggregation.select.length > 256 ||
    !Array.isArray(aggregation.groupBy) ||
    aggregation.groupBy.length > 32
  )
    throw new Error("Invalid aggregation shape");

  const groups = new Set(aggregation.groupBy);

  if (groups.size !== aggregation.groupBy.length) throw new Error("Duplicate GROUP BY field");

  const sourceField = (field: string, json = false) => {
    if (typeof field !== "string") throw new Error("Invalid aggregate field");

    const definition = fieldDefinition(schema, field);

    if (!definition || (definition.type === "json" && !json))
      throw new Error(`Invalid aggregate field: ${field}`);

    return definition;
  };

  for (const field of groups) sourceField(field);

  const fields: Record<string, FieldDefinition> = {};
  const hasAggregates = aggregation.select.some(
    (selection) => selection.expression?.type === "aggregate",
  );

  for (const selection of aggregation.select) {
    if (!selection || !safeResultAlias(selection.alias) || Object.hasOwn(fields, selection.alias))
      throw new Error("Unsafe or duplicate raw result alias");

    const expression = selection.expression;

    if (!expression || typeof expression !== "object")
      throw new Error("Invalid aggregate expression");

    if (expression.type === "field") {
      const definition = sourceField(expression.field, true);

      if ((hasAggregates || groups.size) && !groups.has(expression.field))
        throw new Error("Selected fields must appear in GROUP BY");

      fields[selection.alias] = { type: definition.type, nullable: true };
    } else if (expression.type === "aggregate") {
      if (!["count", "countDistinct", "sum", "avg", "min", "max"].includes(expression.function))
        throw new Error("Unknown aggregate function");

      const definition =
        expression.field === undefined
          ? undefined
          : sourceField(expression.field, expression.function === "count");

      if (!definition && expression.function !== "count")
        throw new Error("Aggregate requires a field");

      if (
        (expression.function === "sum" || expression.function === "avg") &&
        definition?.type !== "number"
      )
        throw new Error("SUM and AVG require numeric fields");

      fields[selection.alias] = {
        type:
          expression.function === "min" || expression.function === "max"
            ? definition!.type
            : "number",
        nullable: !["count", "countDistinct"].includes(expression.function),
      };
    } else throw new Error("Invalid raw expression");
  }

  const checkAliases = (predicate: QueryPredicate): void => {
    if (predicate.type === "and" || predicate.type === "or")
      predicate.predicates.forEach(checkAliases);
    else if (predicate.type === "not") checkAliases(predicate.predicate);
    else if (!Object.hasOwn(fields, predicate.field))
      throw new Error(`Unknown aggregate result alias: ${predicate.field}`);
  };

  if (aggregation.having) checkAliases(aggregation.having);

  return { name: "aggregate", fields, indexes: [], allowAdditionalFields: false };
}
