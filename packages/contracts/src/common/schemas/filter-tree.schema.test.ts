import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { toValidationIssues } from "@tenon/exceptions";
import type { ValidationIssue } from "@tenon/exceptions";

import { createFilterTreeSchema } from "./filter-tree.schema.ts";

const filters = {
  name: { type: VALUE_TYPES.TEXT },
  score: { type: VALUE_TYPES.NUMBER },
  createdAt: { type: VALUE_TYPES.DATE_TIME },
  locale: { type: VALUE_TYPES.ENUM, values: ["en", "zh-CN"] },
  verified: { type: VALUE_TYPES.BOOLEAN },
  note: { type: VALUE_TYPES.TEXT, nullable: true },
  nullableScore: { type: VALUE_TYPES.NUMBER, nullable: true },
  nullableDate: { type: VALUE_TYPES.DATE_TIME, nullable: true },
  nullableLocale: { type: VALUE_TYPES.ENUM, values: ["en", "zh-CN"], nullable: true },
  nullableVerified: { type: VALUE_TYPES.BOOLEAN, nullable: true },
} as const;

it("accepts a declared text rule and rejects a rule for a hidden field", () => {
  const schema = createFilterTreeSchema(filters);
  const tree = {
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "Alice" }],
  };
  expect(schema.parse(tree)).toStrictEqual(tree);
  const result = schema.safeParse({
    combinator: "and",
    rules: [{ field: "password", operator: "=", value: "secret" }],
  });
  expect(result.success).toBe(false);
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0, "field"], code: "INVALID_VALUE" },
  ]);
});

const legalRules = [
  ...["contains", "doesNotContain", "=", "!=", "beginsWith", "endsWith"].map((operator) => ({
    field: "name",
    operator,
    value: "Alice",
  })),
  ...["=", "!=", "<", "<=", ">", ">="].map((operator) => ({ field: "score", operator, value: 2 })),
  { field: "score", operator: "between", value: [1, 1] },
  ...["<", "<=", ">", ">="].map((operator) => ({
    field: "createdAt",
    operator,
    value: "2026-10-04T10:00:00+10:00",
  })),
  {
    field: "createdAt",
    operator: "between",
    value: ["2026-10-04T10:00:00+10:00", "2026-10-04T01:00:00Z"],
  },
  ...["=", "!="].map((operator) => ({ field: "locale", operator, value: "en" })),
  ...["in", "notIn"].map((operator) => ({ field: "locale", operator, value: ["en", "zh-CN"] })),
  { field: "verified", operator: "=", value: false },
  ...["note", "nullableScore", "nullableDate", "nullableLocale", "nullableVerified"].flatMap(
    (field) => [
      { field, operator: "null" },
      { field, operator: "notNull" },
    ],
  ),
];

it("covers all 33 supported field/operator combinations", () => {
  expect(legalRules).toHaveLength(33);
});

it.each(legalRules)("accepts $field $operator", (rule) => {
  const tree = { combinator: "and", rules: [rule] };
  expect(createFilterTreeSchema(filters).parse(tree)).toStrictEqual(tree);
});

it("validates browser calendar dates using the supplied date schema", () => {
  const schema = createFilterTreeSchema(filters, { dateValue: z.iso.date() });
  const tree = {
    combinator: "and",
    rules: [{ field: "createdAt", operator: "between", value: ["2026-10-04", "2026-10-05"] }],
  };
  expect(schema.parse(tree)).toStrictEqual(tree);
  expect(
    schema.safeParse({
      combinator: "and",
      rules: [{ field: "createdAt", operator: ">", value: "2026-10-04T00:00:00Z" }],
    }).success,
  ).toBe(false);
});

it("accepts a closed same-day calendar range while rejecting reversed days and empty instant ranges", () => {
  const calendarSchema = createFilterTreeSchema(filters, { dateValue: z.iso.date() });
  const sameDay = treeWithRule({
    field: "createdAt",
    operator: "between",
    value: ["2026-10-04", "2026-10-04"],
  });
  expect(calendarSchema.parse(sameDay)).toStrictEqual(sameDay);
  expect(
    calendarSchema.safeParse(
      treeWithRule({
        field: "createdAt",
        operator: "between",
        value: ["2026-10-05", "2026-10-04"],
      }),
    ).success,
  ).toBe(false);
  expect(
    createFilterTreeSchema(filters).safeParse(
      treeWithRule({
        field: "createdAt",
        operator: "between",
        value: ["2026-10-04T00:00:00Z", "2026-10-04T00:00:00Z"],
      }),
    ).success,
  ).toBe(false);
});

const unsupportedDates = [
  "0000-01-01T00:00:00Z",
  "0000-12-31T23:59:59.123456+10:00",
  "2026-10-04T00:00:00+16:00",
  "2026-10-04T00:00:00-16:00",
  "2026-10-04T00:00:00+23:59",
  "2026-10-04T00:00:00.0000004Z",
];
it("retains six PostgreSQL-incompatible ISO dates", () => {
  expect(unsupportedDates).toHaveLength(6);
});
it.each(unsupportedDates)("rejects unsupported date %s at the submitted value", (value) => {
  const schema = createFilterTreeSchema(filters);
  const result = schema.safeParse(treeWithRule({ field: "createdAt", operator: ">", value }));
  expect(result.success).toBe(false);
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0, "value"], code: "INVALID_VALUE" },
  ]);
});

it("applies the supported year profile to calendar-date overrides and range bounds", () => {
  const calendarSchema = createFilterTreeSchema(filters, { dateValue: z.iso.date() });
  const result = calendarSchema.safeParse(
    treeWithRule({ field: "createdAt", operator: ">", value: "0000-01-01" }),
  );
  expect(result.success).toBe(false);
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0, "value"], code: "INVALID_VALUE" },
  ]);
  const tree = treeWithRule({
    field: "createdAt",
    operator: "between",
    value: ["0001-01-01", "0001-01-02"],
  });
  expect(calendarSchema.parse(tree)).toStrictEqual(tree);
  const range = createFilterTreeSchema(filters).safeParse(
    treeWithRule({
      field: "createdAt",
      operator: "between",
      value: ["0000-01-01T00:00:00Z", "0001-01-01T00:00:00Z"],
    }),
  );
  expect(toValidationIssues(range.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0, "value", 0], code: "INVALID_VALUE" },
  ]);
});

it("preserves sub-millisecond precision when ordering date ranges", () => {
  const schema = createFilterTreeSchema(filters);
  const earlier = "2026-10-04T10:00:00.000001+10:00";
  const later = "2026-10-04T00:00:00.000002Z";
  const tree = treeWithRule({ field: "createdAt", operator: "between", value: [earlier, later] });
  expect(schema.parse(tree)).toStrictEqual(tree);
  const reversed = schema.safeParse(
    treeWithRule({ field: "createdAt", operator: "between", value: [later, earlier] }),
  );
  const equal = schema.safeParse(
    treeWithRule({
      field: "createdAt",
      operator: "between",
      value: [earlier, "2026-10-04T00:00:00.0000010Z"],
    }),
  );
  expect(reversed.success).toBe(false);
  expect(equal.success).toBe(false);
  expect(toValidationIssues(reversed.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0], code: "INVALID_VALUE" },
  ]);
  expect(toValidationIssues(equal.error?.issues ?? [])).toStrictEqual([
    { path: ["rules", 0], code: "INVALID_VALUE" },
  ]);
});

// Wrap a boundary payload as one rule without trusting its field/operator/value shape.
function treeWithRule(rule: unknown) {
  return { combinator: "and", rules: [rule] };
}

const textRule = { field: "name", operator: "contains", value: "Alice" };
const invalidTrees: { name: string; tree: unknown; issues: ValidationIssue[] }[] = [
  {
    name: "third group level",
    tree: {
      combinator: "and",
      rules: [{ combinator: "or", rules: [{ combinator: "and", rules: [textRule] }] }],
    },
    issues: [{ path: ["rules", 0, "rules", 0, "field"], code: "INVALID_VALUE" }],
  },
  {
    name: "eleven rules across groups",
    tree: {
      combinator: "and",
      rules: [textRule, { combinator: "or", rules: Array.from({ length: 10 }, () => textRule) }],
    },
    issues: [{ path: [], code: "INVALID_VALUE" }],
  },
  {
    name: "empty root",
    tree: { combinator: "and", rules: [] },
    issues: [{ path: ["rules"], code: "MIN_LENGTH", params: { min: 1 } }],
  },
  {
    name: "empty subgroup",
    tree: { combinator: "and", rules: [{ combinator: "or", rules: [] }] },
    issues: [{ path: ["rules", 0, "rules"], code: "MIN_LENGTH", params: { min: 1 } }],
  },
  {
    name: "unknown field",
    tree: treeWithRule({ ...textRule, field: "password" }),
    issues: [{ path: ["rules", 0, "field"], code: "INVALID_VALUE" }],
  },
  {
    name: "prototype field",
    tree: treeWithRule({ ...textRule, field: "constructor" }),
    issues: [{ path: ["rules", 0, "field"], code: "INVALID_VALUE" }],
  },
  {
    name: "text comparison",
    tree: treeWithRule({ ...textRule, operator: ">" }),
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "date equality",
    tree: treeWithRule({ field: "createdAt", operator: "=", value: "2026-10-04T00:00:00Z" }),
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "boolean inequality",
    tree: treeWithRule({ field: "verified", operator: "!=", value: true }),
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "wrong text type",
    tree: treeWithRule({ ...textRule, value: 3 }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "wrong number type",
    tree: treeWithRule({ field: "score", operator: "=", value: "3" }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "infinite number",
    tree: treeWithRule({ field: "score", operator: "=", value: Infinity }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "NaN number",
    tree: treeWithRule({ field: "score", operator: "=", value: NaN }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "wrong boolean type",
    tree: treeWithRule({ field: "verified", operator: "=", value: "true" }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "missing timezone",
    tree: treeWithRule({ field: "createdAt", operator: "<", value: "2026-10-04T00:00:00" }),
    issues: [
      { path: ["rules", 0, "value"], code: "INVALID_FORMAT", params: { format: "datetime" } },
    ],
  },
  {
    name: "reversed number range",
    tree: treeWithRule({ field: "score", operator: "between", value: [2, 1] }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "reversed offset date range",
    tree: treeWithRule({
      field: "createdAt",
      operator: "between",
      value: ["2026-10-04T01:00:00Z", "2026-10-04T10:00:00+10:00"],
    }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "equal instant date range",
    tree: treeWithRule({
      field: "createdAt",
      operator: "between",
      value: ["2026-10-04T00:00:00Z", "2026-10-04T10:00:00+10:00"],
    }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "missing range bound",
    tree: treeWithRule({ field: "score", operator: "between", value: [1] }),
    issues: [{ path: ["rules", 0, "value"], code: "MIN_LENGTH", params: { min: 2 } }],
  },
  {
    name: "enum outside options",
    tree: treeWithRule({ field: "locale", operator: "=", value: "fr" }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_VALUE" }],
  },
  {
    name: "enum array outside options",
    tree: treeWithRule({ field: "locale", operator: "in", value: ["en", "fr"] }),
    issues: [{ path: ["rules", 0, "value", 1], code: "INVALID_VALUE" }],
  },
  {
    name: "empty enum array",
    tree: treeWithRule({ field: "locale", operator: "in", value: [] }),
    issues: [{ path: ["rules", 0, "value"], code: "MIN_LENGTH", params: { min: 1 } }],
  },
  {
    name: "duplicate enum values",
    tree: treeWithRule({ field: "locale", operator: "in", value: ["en", "en"] }),
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_VALUE" }],
  },
  {
    name: "empty text",
    tree: treeWithRule({ ...textRule, value: "" }),
    issues: [{ path: ["rules", 0, "value"], code: "MIN_LENGTH", params: { min: 1 } }],
  },
  {
    name: "long text",
    tree: treeWithRule({ ...textRule, value: "a".repeat(101) }),
    issues: [{ path: ["rules", 0, "value"], code: "MAX_LENGTH", params: { max: 100 } }],
  },
  {
    name: "null on required field",
    tree: treeWithRule({ field: "name", operator: "null" }),
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "value on null rule",
    tree: treeWithRule({ field: "note", operator: "null", value: null }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "NOT group",
    tree: { ...treeWithRule(textRule), not: true },
    issues: [{ path: [], code: "INVALID_VALUE" }],
  },
  {
    name: "group id",
    tree: { ...treeWithRule(textRule), id: "ui-id" },
    issues: [{ path: [], code: "INVALID_VALUE" }],
  },
  {
    name: "rule id",
    tree: treeWithRule({ ...textRule, id: "ui-id" }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "valueSource",
    tree: treeWithRule({ ...textRule, valueSource: "field" }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "disabled rule",
    tree: treeWithRule({ ...textRule, disabled: true }),
    issues: [{ path: ["rules", 0], code: "INVALID_VALUE" }],
  },
  {
    name: "invalid combinator",
    tree: { combinator: "xor", rules: [textRule] },
    issues: [{ path: ["combinator"], code: "INVALID_VALUE" }],
  },
  {
    name: "invalid date range bound",
    tree: treeWithRule({
      field: "createdAt",
      operator: "between",
      value: ["not-date", "2026-10-04T00:00:00Z"],
    }),
    issues: [
      { path: ["rules", 0, "value", 0], code: "INVALID_FORMAT", params: { format: "datetime" } },
    ],
  },
];

it("retains all 34 rejection cases", () => {
  expect(invalidTrees).toHaveLength(34);
});

it.each(invalidTrees)(
  "rejects $name with public validation paths and codes",
  ({ tree, issues }) => {
    const result = createFilterTreeSchema(filters).safeParse(tree);
    expect(result.success).toBe(false);
    expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual(issues);
  },
);

it("accepts ten rules spread across root and subgroups", () => {
  const tree = {
    combinator: "or",
    rules: [textRule, { combinator: "and", rules: Array.from({ length: 9 }, () => textRule) }],
  };
  expect(createFilterTreeSchema(filters).parse(tree)).toStrictEqual(tree);
});

const referenceFilters = {
  actorId: { type: VALUE_TYPES.REFERENCE },
  targetId: { type: VALUE_TYPES.REFERENCE, nullable: true },
} as const;
const referenceIds = [crypto.randomUUID(), crypto.randomUUID()] as const;

it("accepts distinct UUID membership and nullable checks for reference fields", () => {
  const schema = createFilterTreeSchema(referenceFilters);
  const tree = {
    combinator: "or",
    rules: [
      { field: "actorId", operator: "in", value: [...referenceIds] },
      { field: "actorId", operator: "notIn", value: [referenceIds[0]] },
      { field: "targetId", operator: "null" },
      { field: "targetId", operator: "notNull" },
    ],
  };
  expect(schema.parse(tree)).toStrictEqual(tree);
});

const invalidReferenceRules = [
  {
    name: "equality",
    rule: { field: "actorId", operator: "=", value: referenceIds[0] },
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "scalar value",
    rule: { field: "actorId", operator: "in", value: referenceIds[0] },
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_TYPE" }],
  },
  {
    name: "empty array",
    rule: { field: "actorId", operator: "in", value: [] },
    issues: [{ path: ["rules", 0, "value"], code: "MIN_LENGTH", params: { min: 1 } }],
  },
  {
    name: "non-UUID value",
    rule: { field: "actorId", operator: "notIn", value: [referenceIds[0], "user-1"] },
    issues: [
      { path: ["rules", 0, "value", 1], code: "INVALID_FORMAT", params: { format: "uuid" } },
    ],
  },
  {
    name: "case-insensitive duplicate",
    rule: {
      field: "actorId",
      operator: "in",
      value: [referenceIds[0], referenceIds[0].toUpperCase()],
    },
    issues: [{ path: ["rules", 0, "value"], code: "INVALID_VALUE" }],
  },
  {
    name: "null on required reference",
    rule: { field: "actorId", operator: "null" },
    issues: [{ path: ["rules", 0, "operator"], code: "INVALID_VALUE" }],
  },
  {
    name: "set above one hundred values",
    rule: {
      field: "actorId",
      operator: "notIn",
      value: Array.from({ length: 101 }, () => crypto.randomUUID()),
    },
    issues: [{ path: ["rules", 0, "value"], code: "MAX_LENGTH", params: { max: 100 } }],
  },
];
it("retains seven reference rejection cases", () => {
  expect(invalidReferenceRules).toHaveLength(7);
});
it("accepts one hundred distinct reference values", () => {
  const rule = {
    field: "actorId",
    operator: "in",
    value: Array.from({ length: 100 }, () => crypto.randomUUID()),
  };
  expect(createFilterTreeSchema(referenceFilters).parse(treeWithRule(rule))).toStrictEqual(
    treeWithRule(rule),
  );
});
it.each(invalidReferenceRules)("rejects reference $name at its public path", ({ rule, issues }) => {
  const result = createFilterTreeSchema(referenceFilters).safeParse(treeWithRule(rule));
  expect(result.success).toBe(false);
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual(issues);
});
