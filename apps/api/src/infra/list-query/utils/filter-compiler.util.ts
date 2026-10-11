import { and, ilike, notIlike, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import type { ListField } from "#/infra/list-query/types/list-columns.types.ts";
import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree, FilterFields, SearchField } from "@tenon/contracts";

import { escapeLikePattern } from "./like-pattern.util.ts";

// A missing mapping is a declaration error, never permission to silently drop a filter.
export function getListColumn(columns: Readonly<Record<string, ListField>>, field: string) {
  const column = columns[field];
  if (!column || "expression" in column) {
    throw new Error(`Missing list column: ${field}`);
  }
  return column;
}

// The caller passes a validated contracts tree and columns belonging to the current SQL table alias.
export function compileFilterTree(
  tree: FilterTree | undefined,
  filters: FilterFields,
  columns: Readonly<Record<string, ListField>>,
): SQL {
  if (!tree) {
    return sql`true`;
  }
  const conditions = tree.rules.map((rule) => {
    if ("rules" in rule) {
      return compileFilterTree(rule, filters, columns);
    }
    const mapping = columns[rule.field];
    if (!mapping) {
      throw new Error(`Missing list field: ${rule.field}`);
    }
    const column = "expression" in mapping ? mapping.expression : mapping;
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
    const isText = field.type === VALUE_TYPES.TEXT;
    // A numeric parameter must not inherit an integer column's type: fractional bounds stay valid.
    const value =
      field.type === VALUE_TYPES.NUMBER ? sql`${rule.value}::numeric` : sql`${rule.value}`;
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
        return field.type === VALUE_TYPES.DATE_TIME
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
  fields: Readonly<Record<string, SearchField>>,
  columns: Readonly<Record<string, ListField>>,
): SQL {
  if (!keyword) {
    return sql`true`;
  }
  const pattern = `%${escapeLikePattern(keyword)}%`;
  return (
    or(
      ...search.map((field) => {
        const column = getListColumn(columns, field);
        return fields[field]?.keyword === "localizedText"
          ? sql`exists (select 1 from jsonb_each_text(${column}) as translated(locale, value) where translated.value ilike ${pattern})`
          : ilike(column, pattern);
      }),
    ) ?? sql`false`
  );
}
