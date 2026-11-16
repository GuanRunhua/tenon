import { expect, it } from "vite-plus/test";

import { userSearchConfig } from "@tenon/contracts";

import {
  changeListSearch,
  clearListFilters,
  getPaginationCorrection,
  getNextSort,
  getListSearchCorrection,
  replaceListSearch,
} from "./list-navigation.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";
it("cycles from the effective sort and skips a step that would keep the shown order", () => {
  // Default descending column: ascending, then back to the default.
  expect(getNextSort(undefined, "time", "-time")).toBe("time");
  expect(getNextSort("time", "time", "-time")).toBeUndefined();
  // Default ascending column: descending, then back to the default.
  expect(getNextSort(undefined, "name", "name")).toBe("-name");
  expect(getNextSort("-name", "name", "name")).toBeUndefined();
  // Another column: ascending, descending, then the default.
  expect(getNextSort(undefined, "actor", "-time")).toBe("actor");
  expect(getNextSort("actor", "actor", "-time")).toBe("-actor");
  expect(getNextSort("-actor", "actor", "-time")).toBeUndefined();
});
it("replaces only the owned search slice and removes cleared or defaulted owned keys", () => {
  expect(
    replaceListSearch(
      { tenant: "one", childTab: "activity", page: 3, q: "Old", status: "deleted", sort: "name" },
      { page: 1, pageSize: 20, q: " New " },
      userSearchConfig,
    ),
  ).toStrictEqual({ tenant: "one", childTab: "activity", q: "New" });
});
it("does not correct foreign search or key order, but still cleans malformed owned values", () => {
  const raw = { tenant: "one", status: "active", q: "New", childTab: "activity" };
  expect(getListSearchCorrection(raw, userSearchConfig)).toBeUndefined();
  expect(getListSearchCorrection({ ...raw, pageSize: 999 }, userSearchConfig)).toStrictEqual(raw);
});
it("keeps page changes but resets page after all result-set and size changes", () => {
  const state = {
    page: 3,
    pageSize: 50,
    sort: "name",
    q: "Ada",
    status: "active",
    filter: { combinator: "and", rules: [{ field: "name", operator: "contains", value: "Ada" }] },
  };
  expect(changeListSearch(state, { page: 2 })).toStrictEqual({ ...state, page: 2 });
  const patches = [
    { sort: "-name" },
    { q: "Bob" },
    { status: "disabled" },
    { pageSize: 100 },
    { filter: undefined },
  ];
  expect(patches).toHaveLength(5);
  for (const patch of patches) {
    expect(changeListSearch(state, patch)).not.toHaveProperty("page");
  }
  expect(clearListFilters(state, userSearchConfig)).toStrictEqual({ pageSize: 50, sort: "name" });
});
it("writes only a differing pagination correction and omits defaults", () => {
  const pagination = {
    page: 3,
    pageSize: 20,
    total: 45,
    pageCount: 3,
    hasNextPage: false,
    hasPreviousPage: true,
  };
  expect(getPaginationCorrection({ page: 99 }, pagination, userSearchConfig)).toStrictEqual({
    page: 3,
  });
  expect(getPaginationCorrection({ page: 3 }, pagination, userSearchConfig)).toBeUndefined();
  expect(
    getPaginationCorrection(
      { page: 9, pageSize: 50 },
      { ...pagination, page: 1, pageSize: 20 },
      userSearchConfig,
    ),
  ).toStrictEqual({});
});
it("keeps a new valid raw URL while an old match is still rendered and normalizes invalid raw values against that raw URL", () => {
  expect(getListSearchCorrection({ q: "New" }, userSearchConfig)).toBeUndefined();
  expect(getListSearchCorrection({ q: "New", pageSize: 999 }, userSearchConfig)).toStrictEqual({
    q: "New",
  });
});
it("keeps the sort cycle through URL validation, skipping the declaration default's own order", () => {
  const schema = createListSearchSchema(userSearchConfig);
  const cases = [
    ["name", ["name", "-name", undefined]],
    ["createdAt", ["createdAt", undefined, "createdAt"]],
  ] as const;
  expect(cases).toHaveLength(2);
  for (const [field, expected] of cases) {
    let search = schema.parse({});
    const stages: (string | undefined)[] = [];
    for (let step = 0; step < 3; step++) {
      search = schema.parse({
        ...search,
        sort: getNextSort(search.sort, field, userSearchConfig.defaultSort),
      });
      stages.push(search.sort);
    }
    expect(stages).toStrictEqual(expected);
  }
});

it("resets cursor anchors on query edits and replaces the opposite anchor on travel", () => {
  const schema = createListSearchSchema(userSearchConfig, { pagination: "cursor" });
  const state = schema.parse({
    before: "old",
    pageSize: 50,
    q: "Ada",
    status: "active",
    sort: "name",
  });
  expect(schema.parse(changeListSearch(state, { after: "next" }, "cursor"))).toStrictEqual({
    after: "next",
    pageSize: 50,
    q: "Ada",
    status: "active",
    sort: "name",
  });
  expect(
    schema.parse(
      changeListSearch(
        schema.parse({ ...state, before: undefined, after: "old" }),
        { before: "previous" },
        "cursor",
      ),
    ),
  ).toStrictEqual({ before: "previous", pageSize: 50, q: "Ada", status: "active", sort: "name" });
  const patches = [
    { q: "Bob" },
    { sort: "-name" },
    { pageSize: 100 },
    { status: "deleted" },
  ] as const;
  expect(patches).toHaveLength(4);
  for (const patch of patches) {
    const next = schema.parse(changeListSearch(state, patch, "cursor"));
    expect(next).not.toHaveProperty("after");
    expect(next).not.toHaveProperty("before");
    expect(next).not.toHaveProperty("page");
  }
});
it("normalizes only owned cursor keys and silently removes lower-priority flat conditions", () => {
  const filter = {
    combinator: "and",
    rules: [{ field: "name", operator: "contains", value: "Ada" }],
  };
  const raw = {
    tab: "child",
    after: "anchor",
    page: 3,
    pagination: "cursor",
    pageSize: 50,
    status: "deleted",
    name: "Flat",
    "createdAt.from": "2026-10-01",
    filter,
    q: "Keyword",
    sort: "name",
  };
  expect(getListSearchCorrection(raw, userSearchConfig, { pagination: "cursor" })).toStrictEqual({
    tab: "child",
    after: "anchor",
    pageSize: 50,
    filter,
    q: "Keyword",
    sort: "name",
  });
  expect(
    replaceListSearch(
      raw,
      { before: "previous", status: "active", pageSize: 50 },
      userSearchConfig,
      { pagination: "cursor" },
    ),
  ).toStrictEqual({ tab: "child", before: "previous", status: "active", pageSize: 50 });
  expect(
    clearListFilters({ ...raw, page: undefined }, userSearchConfig, { pagination: "cursor" }),
  ).toStrictEqual({ pageSize: 50, sort: "name" });
  expect(() =>
    getListSearchCorrection({ ...raw, filter: "{broken" }, userSearchConfig, {
      pagination: "cursor",
    }),
  ).toThrow("Invalid input");
});
