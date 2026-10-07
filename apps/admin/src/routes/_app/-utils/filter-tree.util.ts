import type { RuleGroupType, RuleType, ValidationMap } from "react-querybuilder";
import { z } from "zod";

import { createFilterTreeSchema, FILTER_FIELD_TYPES } from "@tenon/contracts";
import type { FilterFields, FilterTree } from "@tenon/contracts";

export type FilterQuery = RuleGroupType<RuleType<string, string, unknown>>;

// Increment the local calendar day rather than adding 24 hours across daylight-saving changes.
function toMidnight(value: string, nextDay = false) {
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error("Expected validated calendar date");
  }
  const date = new Date(0);
  date.setFullYear(year, month - 1, day + (nextDay ? 1 : 0));
  date.setHours(0, 0, 0, 0);
  return date.toISOString();
}

// A bound moved to the following midnight flips its inclusivity; other operators keep their meaning.
function toInstantOperator(operator: string) {
  if (operator === "<=") {
    return "<";
  }
  if (operator === ">") {
    return ">=";
  }
  return operator;
}

// Calendar intervals include the final day; the API interval excludes the following local midnight.
export function toInstantFilterTree(tree: FilterTree, fields: FilterFields): unknown {
  return {
    ...tree,
    rules: tree.rules.map((rule) => {
      if ("rules" in rule) {
        return toInstantFilterTree(rule, fields);
      }
      if (fields[rule.field]?.type !== FILTER_FIELD_TYPES.DATE || !("value" in rule)) {
        return rule;
      }
      if (rule.operator === "between") {
        const [from, to] = rule.value;
        if (typeof from !== "string" || typeof to !== "string") {
          throw new Error("Expected validated date bounds");
        }
        return { ...rule, value: [toMidnight(from), toMidnight(to, true)] };
      }
      if (typeof rule.value !== "string") {
        throw new Error("Expected validated date value");
      }
      const nextDay = rule.operator === ">" || rule.operator === "<=";
      const operator = toInstantOperator(rule.operator);
      return { ...rule, operator, value: toMidnight(rule.value, nextDay) };
    }),
  };
}

// URLs and editable drafts must both convert into the API date profile in the current browser zone.
export function createCalendarFilterTreeSchema<const Fields extends FilterFields>(fields: Fields) {
  const instantSchema = createFilterTreeSchema(fields);
  return createFilterTreeSchema(fields, { dateValue: z.iso.date() }).transform((tree, ctx) => {
    if (!instantSchema.safeParse(toInstantFilterTree(tree, fields)).success) {
      ctx.addIssue({
        code: "custom",
        message: "Calendar filter exceeds the supported instant range",
      });
    }
    return tree;
  });
}

// Count scalar rules globally, including rules inside the permitted subgroup level.
export function countFilterRules(query: FilterQuery): number {
  return query.rules.reduce(
    (count, node) => count + ("rules" in node ? countFilterRules(node) : 1),
    0,
  );
}

// Strip RQB identity and editing metadata explicitly; validation retains all requested predicates.
function stripQuery(query: FilterQuery, fields: FilterFields): unknown {
  return {
    combinator: query.combinator,
    rules: query.rules.map((node) => {
      if ("rules" in node) {
        return stripQuery(node, fields);
      }
      if (node.operator === "null" || node.operator === "notNull") {
        return { field: node.field, operator: node.operator };
      }
      const field = fields[node.field];
      let value: unknown = node.value;
      if (field?.type === FILTER_FIELD_TYPES.NUMBER) {
        if (node.operator === "between" && Array.isArray(value)) {
          value = value.map((bound: unknown) =>
            typeof bound === "string" && bound.trim() !== "" ? Number(bound) : bound,
          );
        } else if (typeof value === "string" && value.trim() !== "") {
          value = Number(value);
        }
      }
      if (field?.type === FILTER_FIELD_TYPES.BOOLEAN && (value === "true" || value === "false")) {
        value = value === "true";
      }
      return { field: node.field, operator: node.operator, value };
    }),
  };
}

// Empty or incomplete groups stay editable drafts and never become a partially applied filter.
export function toFilterTree<Fields extends FilterFields>(query: FilterQuery, fields: Fields) {
  return createCalendarFilterTreeSchema(fields).safeParse(stripQuery(query, fields));
}

// Each opening starts a draft from URL state with fresh editing identities.
export function toQueryBuilder(tree: unknown, fields: FilterFields): FilterQuery {
  if (tree === undefined) {
    return { id: crypto.randomUUID(), combinator: "and", rules: [] };
  }
  const parsed = createCalendarFilterTreeSchema(fields).parse(tree);
  return buildQuery(parsed);
}

// Groups and rules both need ids for RQB's rule-local validation styling.
function buildQuery(tree: FilterTree): FilterQuery {
  return {
    id: crypto.randomUUID(),
    combinator: tree.combinator,
    rules: tree.rules.map((node) =>
      "rules" in node
        ? buildQuery(node)
        : { ...node, id: crypto.randomUUID(), value: "value" in node ? node.value : "" },
    ),
  };
}

// Feed the same contracts validation back to RQB, including an empty subgroup's identity.
export function getFilterValidation(query: FilterQuery, fields: FilterFields): ValidationMap {
  const validation: ValidationMap = {};
  if (query.id) {
    validation[query.id] = toFilterTree(query, fields).success;
  }
  for (const node of query.rules) {
    if ("rules" in node) {
      Object.assign(validation, getFilterValidation(node, fields));
    } else if (node.id) {
      validation[node.id] = toFilterTree({ combinator: "and", rules: [node] }, fields).success;
    }
  }
  return validation;
}
