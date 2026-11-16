import { createMemoryHistory, Match, RouterContextProvider } from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { z } from "zod";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { getRouter } from "#/router.tsx";
import { createSearchConfig, VALUE_TYPES, userSearchConfig } from "@tenon/contracts";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { toListInput } from "./list-input.util.ts";
import { getListSearchCorrection, replaceListSearch } from "./list-navigation.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";
import {
  createNormalFilterSchema,
  getNormalFilterValues,
  toFlatFilterValues,
} from "./normal-filter.util.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("drops invalid ordinary URL entries independently but rejects the entire broken filter source", () => {
  const schema = createListSearchSchema(userSearchConfig);
  expect(
    schema.parse({ page: "abc", pageSize: 50, q: "x".repeat(101), status: "gone", name: "" }),
  ).toStrictEqual({ pageSize: 50 });
  const search = {
    page: 2,
    pageSize: 999,
    sort: "password",
    q: "Ada",
    status: "active",
    filter: {
      combinator: "and",
      rules: [
        { field: "name", operator: "contains", value: "Ada" },
        { field: "hidden", operator: "=", value: "x" },
      ],
    },
  };
  expect(schema.safeParse(search).success).toBe(false);
  expect(() => toListInput(search, userSearchConfig)).toThrow(z.ZodError);
});

it("gives filter priority over all flat criteria while preserving independent and foreign state", () => {
  const filter = {
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "Alice" }],
  };
  const raw = {
    tenant: "one",
    childTab: "activity",
    page: 3,
    pageSize: 50,
    q: " Ada ",
    sort: "name",
    status: "deleted",
    name: "Flat",
    "createdAt.from": "2026-10-01",
    filter,
  };
  const normalized = {
    tenant: "one",
    childTab: "activity",
    page: 3,
    pageSize: 50,
    q: "Ada",
    sort: "name",
    filter,
  };
  expect(getListSearchCorrection(raw, userSearchConfig)).toStrictEqual(normalized);
  expect(replaceListSearch(raw, raw, userSearchConfig)).toStrictEqual(normalized);
  expect(getNormalFilterValues(raw, userSearchConfig)).toStrictEqual({});
  expect(toListInput(raw, userSearchConfig)).toStrictEqual({
    pagination: "offset",
    page: 3,
    pageSize: 50,
    q: "Ada",
    sort: "name",
    filter,
  });
});

it("preserves simple AND RQB submissions as JSON and omits only empty/pagination defaults", () => {
  const schema = createListSearchSchema(userSearchConfig);
  const filter = {
    combinator: "and",
    rules: [{ field: "createdAt", operator: "between", value: ["2026-10-04", "2026-10-04"] }],
  };
  expect(
    schema.parse({ page: 1, pageSize: 20, sort: "-createdAt", q: "   ", status: "active", filter }),
  ).toStrictEqual({ sort: "-createdAt", filter });
  expect(schema.safeParse({ filter: "{broken", status: "active", extra: "ignored" }).success).toBe(
    false,
  );
});

const scalarConfig = createSearchConfig({
  item: z.object({
    id: z.uuid(),
    name: z.string(),
    count: z.number().default(5),
    enabled: z.boolean(),
    status: z.enum(["", "all", "active", "disabled"]),
    createdAt: z.iso.datetime({ offset: true }),
    hidden: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
    count: { valueType: VALUE_TYPES.NUMBER, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
    hidden: { valueType: VALUE_TYPES.TEXT },
  },
  defaultSort: "name",
});
it("round trips scalar/multi enum, zero/false, empty enum and typed normal drafts without RQB identities", () => {
  const schema = createListSearchSchema(scalarConfig);
  const search = schema.parse({
    name: "Ada",
    count: 0,
    enabled: false,
    status: ["", "all"],
    hidden: "ignored",
  });
  expect(search).toStrictEqual({ name: "Ada", count: 0, enabled: false, status: ["", "all"] });
  const normalValues = getNormalFilterValues(search, scalarConfig);
  expect(normalValues).toStrictEqual({
    name: "Ada",
    count: 0,
    enabled: false,
    status: ["", "all"],
  });
  expectTypeOf(normalValues.count).toEqualTypeOf<number | undefined>();
  expectTypeOf(normalValues.enabled).toEqualTypeOf<boolean | undefined>();
  expectTypeOf(normalValues.status).toEqualTypeOf<
    readonly ("" | "all" | "active" | "disabled")[] | undefined
  >();
  expect(toFlatFilterValues(normalValues, scalarConfig)).toStrictEqual(search);
  expect(schema.parse({ status: ["active"] })).toStrictEqual({ status: "active" });
  expect(schema.parse({ status: "" })).toStrictEqual({ status: "" });
  expect(schema.parse({ status: [] })).toStrictEqual({});
  expect(createNormalFilterSchema(scalarConfig).parse({})).toStrictEqual({});
  const input = toListInput(search, scalarConfig);
  expect(input.filter?.rules).toStrictEqual([
    { field: "name", operator: "contains", value: "Ada" },
    { field: "count", operator: "=", value: 0 },
    { field: "enabled", operator: "=", value: false },
    { field: "status", operator: "in", value: ["", "all"] },
  ]);
  expect(input).not.toHaveProperty("hidden");
  expect(input.filter).not.toHaveProperty("id");
});

it("validates selected-mode positions and keeps anchorless cursor search independent of offset", () => {
  const cursorSchema = createListSearchSchema(userSearchConfig, { pagination: "cursor" });
  expect(cursorSchema.parse({ page: 3, after: "next", pageSize: 50 })).toStrictEqual({
    after: "next",
    pageSize: 50,
  });
  expect(cursorSchema.safeParse({ after: "a", before: "b" }).success).toBe(false);
  expect(toListInput({}, userSearchConfig, { pagination: "cursor" })).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-createdAt",
  });
  expect(
    createListSearchSchema(userSearchConfig).parse({ after: "unused", before: "unused", page: 2 }),
  ).toStrictEqual({ page: 2 });
});

it("keeps the real Users route in validation failure for a corrupt filter without requesting broader cached data", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("No list request is authorized for invalid search"));
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({
      initialEntries: ["/system/users?pageSize=50&q=Fixture&status=active&filter=%7Bbroken"],
    }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    email: "admin@example.test",
    name: "Admin",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    locale: "en",
    preferences: preferencesSchema.parse({}),
    permissions: ["user.read"],
  });
  const options = getUserListQueryOptions({
    page: 1,
    pageSize: 50,
    sort: "-createdAt",
    q: "Fixture",
  });
  router.options.context.queryClient.setQueryData(options.queryKey, {
    items: [],
    pagination: {
      page: 1,
      pageSize: 50,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
  await router.load();
  const match = router.state.matches.at(-1);
  expect(match?.status).toBe("error");
  expect(match?.error).toBeDefined();
  expect(request).not.toHaveBeenCalled();
  if (!match) {
    throw new Error("Expected the loaded user route match");
  }
  // SSR renders the same loaded error match through the Router server branch instead of throwing past a client boundary.
  router.update({ context: router.options.context, isServer: true });
  const markup = renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <Match routeId={match.routeId} />
    </RouterContextProvider>,
  );
  expect(markup).not.toContain("No matching results");
  expect(markup).not.toContain('value="Fixture"');
  router.options.context.queryClient.clear();
});

it("rejects the whole normal query when ten valid scalars plus a valid date exceed the rule limit", () => {
  vi.stubEnv("TZ", "UTC");
  const config = createSearchConfig({
    item: z.object({
      id: z.uuid(),
      one: z.string(),
      two: z.string(),
      three: z.string(),
      four: z.string(),
      five: z.string(),
      six: z.string(),
      seven: z.string(),
      eight: z.string(),
      nine: z.string(),
      ten: z.string(),
      occurredAt: z.iso.datetime({ offset: true }),
    }),
    fields: {
      one: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
      two: { valueType: VALUE_TYPES.TEXT, search: true },
      three: { valueType: VALUE_TYPES.TEXT, search: true },
      four: { valueType: VALUE_TYPES.TEXT, search: true },
      five: { valueType: VALUE_TYPES.TEXT, search: true },
      six: { valueType: VALUE_TYPES.TEXT, search: true },
      seven: { valueType: VALUE_TYPES.TEXT, search: true },
      eight: { valueType: VALUE_TYPES.TEXT, search: true },
      nine: { valueType: VALUE_TYPES.TEXT, search: true },
      ten: { valueType: VALUE_TYPES.TEXT, search: true },
      occurredAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
    },
    defaultSort: "one",
  });
  const tenScalars = {
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
    ten: "10",
  };
  expect(Object.keys(tenScalars)).toHaveLength(10);
  expect(createListSearchSchema(config).safeParse(tenScalars).success).toBe(true);
  expect(
    createListSearchSchema(config).safeParse({ "occurredAt.from": "2026-10-04" }).success,
  ).toBe(true);
  expect(
    createListSearchSchema(config).parse({ ...tenScalars, "occurredAt.from": "not-a-date" }),
  ).toStrictEqual(tenScalars);
  const elevenCriteria = { ...tenScalars, "occurredAt.from": "2026-10-04" };
  expect(createListSearchSchema(config).safeParse(elevenCriteria).success).toBe(false);
  expect(() => toListInput(elevenCriteria, config)).toThrow("Invalid list search");
});
