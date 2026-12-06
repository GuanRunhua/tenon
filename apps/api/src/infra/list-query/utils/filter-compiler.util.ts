import {
  and,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notIlike,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";

import type { ListField } from "#/infra/list-query/types/list-columns.types.ts";
import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree, FilterFields, SearchField } from "@tenon/contracts";

import { escapeLikePattern } from "./like-pattern.util.ts";
import { relatedExists } from "./related-exists.util.ts";

// A missing mapping is a declaration error, never permission to silently drop a filter.
export function getListColumn(columns: Readonly<Record<string, ListField>>, field: string) {
  const column = columns[field];
  if (!column || "expression" in column || "related" in column) {
    throw new Error(`Missing list column: ${field}`);
  }
  return "sortNulls" in column ? column.column : column;
}

// Keywords may also match a related column; derived predicates never become keyword targets.
export function getKeywordMapping(columns: Readonly<Record<string, ListField>>, field: string) {
  const mapping = columns[field];
  if (!mapping || "expression" in mapping) {
    throw new Error(`Missing list column: ${field}`);
  }
  return "sortNulls" in mapping ? mapping.column : mapping;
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
    if (!mapping || "related" in mapping) {
      throw new Error(`Missing list field: ${rule.field}`);
    }
    const column: SQLWrapper =
      "expression" in mapping ? mapping.expression : getListColumn(columns, rule.field);
    const field = filters[rule.field];
    if (!field) {
      throw new Error(`Undeclared filter: ${rule.field}`);
    }
    if (rule.operator === "null") {
      return isNull(column);
    }
    if (rule.operator === "notNull") {
      return isNotNull(column);
    }
    if (!("value" in rule)) {
      throw new Error("Missing filter value");
    }
    const isText = field.type === VALUE_TYPES.TEXT;
    // A numeric parameter must not inherit an integer column's type: fractional bounds stay valid.
    const value = field.type === VALUE_TYPES.NUMBER ? sql`${rule.value}::numeric` : rule.value;
    switch (rule.operator) {
      case "=":
        return isText ? sql`lower(${column}) = lower(${rule.value})` : eq(column, value);
      case "!=":
        return isText ? sql`lower(${column}) != lower(${rule.value})` : ne(column, value);
      case "<":
        return lt(column, value);
      case "<=":
        return lte(column, value);
      case ">":
        return gt(column, value);
      case ">=":
        return gte(column, value);
      case "between": {
        const [from, to] = rule.value;
        return field.type === VALUE_TYPES.DATE_TIME
          ? and(gte(column, from), lt(column, to))
          : and(gte(column, sql`${from}::numeric`), lte(column, sql`${to}::numeric`));
      }
      case "in":
        return inArray(column, rule.value);
      case "notIn":
        return field.nullable
          ? or(isNull(column), notInArray(column, rule.value))
          : notInArray(column, rule.value);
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
  keywordFields: readonly string[],
  fields: Readonly<Record<string, SearchField>>,
  columns: Readonly<Record<string, ListField>>,
): SQL {
  if (!keyword) {
    return sql`true`;
  }
  const pattern = `%${escapeLikePattern(keyword)}%`;
  return (
    or(
      ...keywordFields.map((field) => {
        const mapping = getKeywordMapping(columns, field);
        if ("related" in mapping) {
          return relatedExists(mapping.related, mapping.on, ilike(mapping.column, pattern));
        }
        return fields[field]?.keyword === "localizedText"
          ? sql`exists (select 1 from jsonb_each_text(${mapping}) as translated(locale, value) where translated.value ilike ${pattern})`
          : ilike(mapping, pattern);
      }),
    ) ?? sql`false`
  );
}
