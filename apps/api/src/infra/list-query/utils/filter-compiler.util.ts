import { and, ilike, notIlike, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

import { FILTER_FIELD_TYPES } from "@tenon/contracts";
import type { FilterTree, FilterFields } from "@tenon/contracts";

import { escapeLikePattern } from "./like-pattern.util.ts";

// A missing mapping is a declaration error, never permission to silently drop a filter.
export function getListColumn(columns: Readonly<Record<string, PgColumn>>, field: string) {
  const column = columns[field];
  if (!column) {
    throw new Error(`Missing list column: ${field}`);
  }
  return column;
}

// The caller passes a validated contracts tree and columns belonging to the current SQL table alias.
export function compileFilterTree(
  tree: FilterTree | undefined,
  filters: FilterFields,
  columns: Readonly<Record<string, PgColumn>>,
): SQL {
  if (!tree) {
    return sql`true`;
  }
  const conditions = tree.rules.map((rule) => {
    if ("rules" in rule) {
      return compileFilterTree(rule, filters, columns);
    }
    const column = getListColumn(columns, rule.field);
    const field = filters[rule.field];
    if (!field) {
      throw new Error(`Undeclared filter: ${rule.field}`);
    }
    if (rule.operator === "null") {
      return sql`${column} is null`;
    }
    if (rule.operator === "notNull") {
      return sql`${column} is not null`;
    }
    if (!("value" in rule)) {
      throw new Error("Missing filter value");
    }
    const isText = field.type === FILTER_FIELD_TYPES.TEXT;
    // A numeric parameter must not inherit an integer column's type: fractional bounds stay valid.
    const value =
      field.type === FILTER_FIELD_TYPES.NUMBER ? sql`${rule.value}::numeric` : sql`${rule.value}`;
    switch (rule.operator) {
      case "=":
        return isText ? sql`lower(${column}) = lower(${rule.value})` : sql`${column} = ${value}`;
      case "!=":
        return isText ? sql`lower(${column}) != lower(${rule.value})` : sql`${column} != ${value}`;
      case "<":
        return sql`${column} < ${value}`;
      case "<=":
        return sql`${column} <= ${value}`;
      case ">":
        return sql`${column} > ${value}`;
      case ">=":
        return sql`${column} >= ${value}`;
      case "between": {
        const [from, to] = rule.value;
        return field.type === FILTER_FIELD_TYPES.DATE
          ? sql`${column} >= ${from} and ${column} < ${to}`
          : sql`${column} >= ${from}::numeric and ${column} <= ${to}::numeric`;
      }
      case "in":
        return sql`${column} in (${sql.join(
          rule.value.map((item) => sql`${item}`),
          sql`, `,
        )})`;
      case "notIn":
        return sql`${column} not in (${sql.join(
          rule.value.map((item) => sql`${item}`),
          sql`, `,
        )})`;
      default: {
        if (typeof rule.value !== "string") {
          throw new Error("Expected validated text filter");
        }
        const escaped = escapeLikePattern(rule.value);
        const patterns = {
          contains: `%${escaped}%`,
          doesNotContain: `%${escaped}%`,
          beginsWith: `${escaped}%`,
          endsWith: `%${escaped}`,
        };
        const pattern = patterns[rule.operator];
        return rule.operator === "doesNotContain"
          ? notIlike(column, pattern)
          : ilike(column, pattern);
      }
    }
  });
  return (tree.combinator === "and" ? and(...conditions) : or(...conditions)) ?? sql`false`;
}

// Keywords match any declared field; an empty whitelist can never match a nonempty keyword.
export function compileKeyword(
  keyword: string | undefined,
  search: readonly string[],
  columns: Readonly<Record<string, PgColumn>>,
): SQL {
  if (!keyword) {
    return sql`true`;
  }
  return (
    or(
      ...search.map((field) =>
        ilike(getListColumn(columns, field), `%${escapeLikePattern(keyword)}%`),
      ),
    ) ?? sql`false`
  );
}
