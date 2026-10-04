import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { FILTER_FIELD_TYPES, LIST_PAGINATION } from "#/common/constants/list-query.constants.ts";
import type { ListDefinition } from "#/common/types/list-query.types.ts";
import { toValidationIssues } from "@tenon/exceptions";

import { defineListQuery } from "./list-query.factory.ts";

const itemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  createdAt: z.iso.datetime({ offset: true }),
  status: z.enum(["active", "disabled"]),
});

const correctedInputs = [
  { input: { page: -2, pageSize: 101 }, expected: { page: 1, pageSize: 100, sort: "-createdAt" } },
  { input: { page: 0, pageSize: -1 }, expected: { page: 1, pageSize: 1, sort: "-createdAt" } },
  { input: { page: 999, pageSize: 50 }, expected: { page: 999, pageSize: 50, sort: "-createdAt" } },
];

it("retains three pagination correction cases", () => {
  expect(correctedInputs).toHaveLength(3);
});

it.each(correctedInputs)("corrects only pagination bounds for $input", ({ input, expected }) => {
  expect(defineListQuery(config).input.parse(input)).toStrictEqual(expected);
});

it("uses a declared page-size default and preserves accepted result-set parameters", () => {
  const definition = defineListQuery({ ...config, defaultPageSize: 50 });
  const filter = {
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "A" }],
  };
  expect(
    definition.input.parse({
      q: "  Alice  ",
      status: "disabled",
      sort: "name",
      filter,
      internal: undefined,
      after: "not-offset",
      before: "not-offset",
    }),
  ).toStrictEqual({ page: 1, pageSize: 50, sort: "name", q: "Alice", status: "disabled", filter });
});

it("treats a blank keyword as absent while accepting exactly 100 characters", () => {
  const schema = defineListQuery(config).input;
  expect(schema.parse({ q: " \t " }).q).toBeUndefined();
  expect(schema.parse({ q: "x".repeat(100) }).q).toBe("x".repeat(100));
});

const invalidInputs = [
  { page: 1.5 },
  { page: "1" },
  { pageSize: 20.5 },
  { pageSize: "20" },
  { q: "a".repeat(101) },
  { sort: "email" },
  { sort: "-password" },
  { status: "unknown" },
];

it("retains eight invalid input cases", () => {
  expect(invalidInputs).toHaveLength(8);
});

it.each(invalidInputs)("rejects invalid result parameters or pagination types %j", (input) => {
  expect(defineListQuery(config).input.safeParse(input).success).toBe(false);
});

it("derives cursor-only input/output types and strips offset fields", () => {
  const definition = defineListQuery({
    ...config,
    pagination: LIST_PAGINATION.CURSOR,
    defaultPageSize: 100,
  });
  expect(definition.input.parse({ page: 3, after: "next" })).toStrictEqual({
    pageSize: 100,
    sort: "-createdAt",
    after: "next",
  });
  expect(definition.input.parse({ before: "previous" })).toStrictEqual({
    pageSize: 100,
    sort: "-createdAt",
    before: "previous",
  });
  expectTypeOf<keyof z.output<typeof definition.input>>().toEqualTypeOf<
    "pageSize" | "sort" | "q" | "status" | "filter" | "after" | "before"
  >();
  expectTypeOf<keyof z.output<typeof definition.output>["pagination"]>().toEqualTypeOf<
    "pageSize" | "hasNextPage" | "hasPreviousPage" | "startCursor" | "endCursor"
  >();
});

it("reports the later supplied cursor when after and before are both present", () => {
  const schema = defineListQuery({ ...config, pagination: LIST_PAGINATION.CURSOR }).input;
  const forward = schema.safeParse({ after: "a", before: "b" });
  const backward = schema.safeParse({ before: "b", after: "a" });
  expect(forward.success).toBe(false);
  expect(backward.success).toBe(false);
  expect(toValidationIssues(forward.error?.issues ?? [])).toStrictEqual([
    { path: ["before"], code: "INVALID_VALUE" },
  ]);
  expect(toValidationIssues(backward.error?.issues ?? [])).toStrictEqual([
    { path: ["after"], code: "INVALID_VALUE" },
  ]);
});

it("accepts long opaque cursor positions without decoding their contents", () => {
  const schema = defineListQuery({ ...config, pagination: LIST_PAGINATION.CURSOR }).input;
  expect(schema.safeParse({ after: "x".repeat(512) }).success).toBe(true);
  expect(schema.parse({ after: "x".repeat(2000) }).after).toBe("x".repeat(2000));
  expect(schema.parse({ before: "x".repeat(2000) }).before).toBe("x".repeat(2000));
});

it("reports unsupported dates at the full list-input filter path", () => {
  const result = defineListQuery(config).input.safeParse({
    filter: {
      combinator: "and",
      rules: [{ field: "createdAt", operator: ">", value: "0000-01-01T00:00:00Z" }],
    },
  });
  expect(result.success).toBe(false);
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["filter", "rules", 0, "value"], code: "INVALID_VALUE" },
  ]);
});
const config = {
  item: itemSchema,
  pagination: LIST_PAGINATION.OFFSET,
  search: ["name", "email"],
  quickFilters: { status: itemSchema.shape.status },
  filters: {
    name: { type: FILTER_FIELD_TYPES.TEXT },
    createdAt: { type: FILTER_FIELD_TYPES.DATE },
  },
  sort: ["name", "createdAt"],
  defaultSort: "-createdAt",
} as const;

it("derives defaults and preserves the list's declaration", () => {
  const definition = defineListQuery(config);
  expect(definition.input.parse({})).toStrictEqual({ page: 1, pageSize: 20, sort: "-createdAt" });
  expect(definition.item).toBe(itemSchema);
  expect(definition.filters).toBe(config.filters);
  expect(definition.pagination).toBe("offset");
  expect(definition.search).toStrictEqual(["name", "email"]);
  expectTypeOf(definition.pagination).toEqualTypeOf<"offset">();
  expectTypeOf(definition.filters.name.type).toEqualTypeOf<"text">();
  expectTypeOf(definition.filters.createdAt.type).toEqualTypeOf<"date">();
  expectTypeOf<z.output<typeof definition.input>["sort"]>().toEqualTypeOf<
    "name" | "-name" | "createdAt" | "-createdAt"
  >();
  expectTypeOf<z.output<typeof definition.input>["status"]>().toEqualTypeOf<
    "active" | "disabled" | undefined
  >();
  expectTypeOf<z.output<typeof definition.output>["items"][number]>().toEqualTypeOf<
    z.output<typeof itemSchema>
  >();
  expectTypeOf<z.input<typeof definition.input>["sort"]>().toEqualTypeOf<
    "name" | "-name" | "createdAt" | "-createdAt" | undefined
  >();
  expectTypeOf<keyof z.output<typeof definition.input>>().toEqualTypeOf<
    "page" | "pageSize" | "sort" | "q" | "status" | "filter"
  >();
  expectTypeOf<keyof z.output<typeof definition.output>["pagination"]>().toEqualTypeOf<
    "page" | "pageSize" | "total" | "pageCount" | "hasNextPage" | "hasPreviousPage"
  >();
  expectTypeOf(definition).toExtend<ListDefinition>();
});

it("allows empty search and filter declarations", () => {
  const definition = defineListQuery({ ...config, search: [], filters: {}, quickFilters: {} });
  expect(definition.input.parse({})).toStrictEqual({ page: 1, pageSize: 20, sort: "-createdAt" });
  expect(
    definition.input.safeParse({
      filter: { combinator: "and", rules: [{ field: "name", operator: "=", value: "A" }] },
    }).success,
  ).toBe(false);
});

it("preserves search inference for nullable, optional and enum string outputs", () => {
  const definition = defineListQuery({
    item: z.object({
      id: z.uuid(),
      label: z.string().nullable(),
      nickname: z.string().optional(),
      status: z.enum(["active", "disabled"]),
      createdAt: z.iso.datetime({ offset: true }),
    }),
    pagination: LIST_PAGINATION.OFFSET,
    search: ["label", "nickname", "status", "createdAt"],
    quickFilters: {},
    filters: {},
    sort: ["id"],
    defaultSort: "id",
  });
  expect(definition.input.parse({ q: " Alice " })).toStrictEqual({
    page: 1,
    pageSize: 20,
    sort: "id",
    q: "Alice",
  });
  expectTypeOf(definition.search).toEqualTypeOf<
    readonly ["label", "nickname", "status", "createdAt"]
  >();
});

// These calls are compiled but never executed: each rejection protects declaration ownership.
function _assertInvalidDefinitions() {
  const nonTextConfig = {
    ...config,
    item: itemSchema.extend({
      createdAt: z.date(),
      verified: z.boolean(),
      count: z.number(),
      empty: z.null(),
      missing: z.undefined(),
      mixed: z.union([z.string(), z.number()]),
    }),
  };
  // @ts-expect-error A Date output cannot be used as a keyword field.
  defineListQuery({ ...nonTextConfig, search: ["createdAt"] });
  // @ts-expect-error A boolean output cannot be used as a keyword field.
  defineListQuery({ ...nonTextConfig, search: ["verified"] });
  // @ts-expect-error A number output cannot be used as a keyword field.
  defineListQuery({ ...nonTextConfig, search: ["count"] });
  // @ts-expect-error Null alone does not describe a string field.
  defineListQuery({ ...nonTextConfig, search: ["empty"] });
  // @ts-expect-error Undefined alone does not describe a string field.
  defineListQuery({ ...nonTextConfig, search: ["missing"] });
  // @ts-expect-error A string/number union may produce non-string values.
  defineListQuery({ ...nonTextConfig, search: ["mixed"] });
  // @ts-expect-error Search fields must be exposed by the item schema.
  defineListQuery({ ...config, search: ["password"] });
  // @ts-expect-error Sort fields must be exposed by the item schema.
  defineListQuery({ ...config, sort: ["password"], defaultSort: "password" });
  // @ts-expect-error Default sorting must come from the selected sort fields.
  defineListQuery({ ...config, defaultSort: "email" });
  // @ts-expect-error Stable sorting needs a returned id.
  defineListQuery({ ...config, item: z.object({ name: z.string() }) });
  // @ts-expect-error Defaults are restricted to the supported page sizes.
  defineListQuery({ ...config, defaultPageSize: 10 });
  // @ts-expect-error At least one sortable field is required.
  defineListQuery({ ...config, sort: [] });
  const hiddenFilter = {
    ...config,
    filters: { password: { type: FILTER_FIELD_TYPES.TEXT } },
  } as const;
  // @ts-expect-error A predeclared config cannot filter a hidden field.
  defineListQuery(hiddenFilter);
  const hiddenQuickFilter = { ...config, quickFilters: { password: z.string() } } as const;
  // @ts-expect-error Quick filters also require returned fields.
  defineListQuery(hiddenQuickFilter);
  const overlappingFilters = {
    ...config,
    filters: { status: { type: FILTER_FIELD_TYPES.ENUM, values: ["active", "disabled"] } },
  } as const;
  // @ts-expect-error Quick and advanced filters must be disjoint even for predeclared configs.
  defineListQuery(overlappingFilters);
  const reservedQuickFilter = {
    ...config,
    item: itemSchema.extend({ q: z.string() }),
    quickFilters: { q: z.string() },
  } as const;
  // @ts-expect-error A returned field still cannot replace a protocol parameter.
  defineListQuery(reservedQuickFilter);
}
