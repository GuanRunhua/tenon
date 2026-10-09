import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { createListSearchSchema } from "./list-search.util.ts";
import {
  createOrdinaryFilterSchema,
  getOrdinaryFilterValues,
  toFlatFilterValues,
  toOrdinaryFilterTree,
} from "./ordinary-filter.util.ts";

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    status: z.enum(["", "all", "ready"]),
    count: z.number(),
    enabled: z.boolean(),
    createdAt: z.string(),
    hidden: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, search: true, keyword: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    count: { valueType: VALUE_TYPES.NUMBER, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
  },
  defaultSort: "name",
});

it("round-trips typed ordinary values without rule identities and retains zero, false and empty enum members", () => {
  const values = createOrdinaryFilterSchema(CONFIG).parse({
    name: "Alice",
    status: ["", "ready"],
    count: 0,
    enabled: false,
    createdAt: { from: "2026-10-01", to: "2026-10-01" },
  });
  expectTypeOf(values.count).toEqualTypeOf<number | undefined>();
  expectTypeOf(values.status).toEqualTypeOf<readonly ("" | "all" | "ready")[] | undefined>();
  const flat = toFlatFilterValues(values, CONFIG);
  expect(flat).toStrictEqual({
    name: "Alice",
    status: ["", "ready"],
    count: 0,
    enabled: false,
    "createdAt.from": "2026-10-01",
    "createdAt.to": "2026-10-01",
  });
  expect(getOrdinaryFilterValues(flat, CONFIG)).toStrictEqual(values);
  expect(toOrdinaryFilterTree(values, CONFIG)).toMatchObject({
    success: true,
    data: {
      combinator: "and",
      rules: [
        { field: "name", operator: "contains", value: "Alice" },
        { field: "status", operator: "in", value: ["", "ready"] },
        { field: "count", operator: "=", value: 0 },
        { field: "enabled", operator: "=", value: false },
        { field: "createdAt", operator: "between", value: ["2026-10-01", "2026-10-01"] },
      ],
    },
  });
  expect(toOrdinaryFilterTree({}, CONFIG)).toStrictEqual({ success: true, data: undefined });
});

it("keeps filter priority and fails invalid trees instead of reviving discarded ordinary values", () => {
  const schema = createListSearchSchema(CONFIG);
  const filter = { combinator: "and", rules: [{ field: "status", operator: "=", value: "all" }] };
  expect(
    schema.parse({
      filter,
      status: "ready",
      name: "Alice",
      "createdAt.from": "2026-10-01",
      q: "separate",
      sort: "name",
      page: 3,
    }),
  ).toStrictEqual({ filter, q: "separate", sort: "name", page: 3 });
  expect(
    schema.safeParse({
      filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: "invalid" }] },
      status: "ready",
    }).success,
  ).toBe(false);
  expect(schema.parse({ status: ["ready"], count: 0, enabled: false })).toStrictEqual({
    status: "ready",
    count: 0,
    enabled: false,
  });
  expect(
    createListSearchSchema(CONFIG, { pagination: "cursor" }).parse({ page: 3, after: "token" }),
  ).toStrictEqual({ after: "token" });
});

it("rejects partial dates and reversed ranges while allowing either calendar bound", () => {
  expect(toOrdinaryFilterTree({ createdAt: { from: "" } }, CONFIG).success).toBe(false);
  expect(
    toOrdinaryFilterTree({ createdAt: { from: "2026-10-02", to: "2026-10-01" } }, CONFIG).success,
  ).toBe(false);
  expect(toOrdinaryFilterTree({ createdAt: { to: "2026-10-01" } }, CONFIG).success).toBe(true);
});
