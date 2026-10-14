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

const REFERENCE_CONFIG = createSearchConfig({
  item: z.object({ id: z.uuid(), name: z.string(), actorId: z.uuid() }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, sort: true },
    actorId: { valueType: VALUE_TYPES.REFERENCE, search: true },
  },
  defaultSort: "name",
});
const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000001";
const OTHER_ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000002";

it("treats reference values as UUID sets meaning membership, with a scalar flat form for one", () => {
  const values = getOrdinaryFilterValues({ actorId: ACTOR_ID }, REFERENCE_CONFIG);
  expect(values).toStrictEqual({ actorId: [ACTOR_ID] });
  expectTypeOf(values.actorId).toEqualTypeOf<readonly string[] | undefined>();
  expect(toFlatFilterValues(values, REFERENCE_CONFIG)).toStrictEqual({ actorId: ACTOR_ID });
  const both = { actorId: [ACTOR_ID, OTHER_ACTOR_ID] };
  expect(toFlatFilterValues(both, REFERENCE_CONFIG)).toStrictEqual(both);
  expect(getOrdinaryFilterValues(both, REFERENCE_CONFIG)).toStrictEqual(both);
  expect(toOrdinaryFilterTree(both, REFERENCE_CONFIG)).toStrictEqual({
    success: true,
    data: {
      combinator: "and",
      rules: [{ field: "actorId", operator: "in", value: [ACTOR_ID, OTHER_ACTOR_ID] }],
    },
  });
});

const invalidReferenceValues = [
  { name: "an empty set", actorId: [] },
  { name: "a non-UUID value", actorId: ["actor-1"] },
  { name: "a case-insensitive duplicate", actorId: [ACTOR_ID, ACTOR_ID.toUpperCase()] },
  {
    name: "more than one hundred values",
    actorId: Array.from(
      { length: 101 },
      (_, index) => `019a17e4-3c4b-7000-8000-${String(index).padStart(12, "0")}`,
    ),
  },
];
it("retains four rejected reference value sets", () => {
  expect(invalidReferenceValues).toHaveLength(4);
});
it.each(invalidReferenceValues)("rejects a reference value set with $name", ({ actorId }) => {
  expect(createOrdinaryFilterSchema(REFERENCE_CONFIG).safeParse({ actorId }).success).toBe(false);
  expect(createListSearchSchema(REFERENCE_CONFIG).parse({ actorId })).toStrictEqual({});
});

it("normalizes flat reference URLs and keeps reference condition trees in both modes", () => {
  const schema = createListSearchSchema(REFERENCE_CONFIG, { pagination: "cursor" });
  expect(schema.parse({ actorId: [ACTOR_ID] })).toStrictEqual({ actorId: ACTOR_ID });
  expect(schema.parse({ actorId: [ACTOR_ID, OTHER_ACTOR_ID] })).toStrictEqual({
    actorId: [ACTOR_ID, OTHER_ACTOR_ID],
  });
  const hundred = Array.from(
    { length: 100 },
    (_, index) => `019a17e4-3c4b-7000-8000-${String(index).padStart(12, "0")}`,
  );
  expect(schema.parse({ actorId: hundred })).toStrictEqual({ actorId: hundred });
  for (const operator of ["in", "notIn"]) {
    const filter = {
      combinator: "and",
      rules: [{ field: "actorId", operator, value: [ACTOR_ID] }],
    };
    expect(schema.parse({ filter, actorId: OTHER_ACTOR_ID })).toStrictEqual({ filter });
  }
  expect(
    schema.safeParse({
      filter: { combinator: "and", rules: [{ field: "actorId", operator: "=", value: ACTOR_ID }] },
    }).success,
  ).toBe(false);
});

it("round-trips anonymous plus named reference choices as an OR subgroup inside surrounding AND", async () => {
  const { auditLogSearchConfig } = await import("@tenon/contracts");
  const { NULL_REFERENCE_VALUE } =
    await import("#/routes/_app/-constants/reference-filter.constants.ts");
  const { toListInput } = await import("./list-input.util.ts");
  const id = "019a17e4-3c4b-7000-8000-000000000001";
  const search = createListSearchSchema(auditLogSearchConfig, { pagination: "cursor" }).parse({
    actorId: [NULL_REFERENCE_VALUE, id],
    action: "user.signIn",
    "occurredAt.from": "2026-10-14",
  });
  expect(getOrdinaryFilterValues(search, auditLogSearchConfig).actorId).toStrictEqual([
    NULL_REFERENCE_VALUE,
    id,
  ]);
  const input = toListInput(search, auditLogSearchConfig, { pagination: "cursor" });
  expect(input.filter).toMatchObject({
    combinator: "and",
    rules: [
      { field: "occurredAt", operator: ">=" },
      { field: "action", operator: "in", value: ["user.signIn"] },
      {
        combinator: "or",
        rules: [
          { field: "actorId", operator: "null" },
          { field: "actorId", operator: "in", value: [id] },
        ],
      },
    ],
  });
  expect(JSON.stringify(input)).not.toContain(NULL_REFERENCE_VALUE);
  expect(
    toListInput({ actorId: NULL_REFERENCE_VALUE }, auditLogSearchConfig, { pagination: "cursor" })
      .filter,
  ).toStrictEqual({ combinator: "and", rules: [{ field: "actorId", operator: "null" }] });
});
