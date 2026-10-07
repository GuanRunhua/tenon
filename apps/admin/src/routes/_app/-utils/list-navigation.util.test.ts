import { expect, it } from "vite-plus/test";

import { userListDefinition } from "@tenon/contracts";

import {
  changeListSearch,
  clearListFilters,
  getPaginationCorrection,
  getNextSort,
  getListSearchCorrection,
  replaceListSearch,
} from "./list-navigation.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";
it("cycles explicit sorting ascending, descending, then removes the override", () => {
  expect(getNextSort(undefined, "name")).toBe("name");
  expect(getNextSort("name", "name")).toBe("-name");
  expect(getNextSort("-name", "name")).toBeUndefined();
  expect(getNextSort("-createdAt", "name")).toBe("name");
});
it("replaces only the owned search slice and removes cleared or defaulted owned keys", () => {
  expect(
    replaceListSearch(
      { tenant: "one", childTab: "activity", page: 3, q: "Old", status: "deleted", sort: "name" },
      { page: 1, pageSize: 20, q: " New " },
      userListDefinition,
    ),
  ).toStrictEqual({ tenant: "one", childTab: "activity", q: "New" });
});
it("does not correct foreign search or key order, but still cleans malformed owned values", () => {
  const raw = { tenant: "one", status: "active", q: "New", childTab: "activity" };
  expect(getListSearchCorrection(raw, userListDefinition)).toBeUndefined();
  expect(getListSearchCorrection({ ...raw, pageSize: 999 }, userListDefinition)).toStrictEqual(raw);
});
it("keeps page changes but resets page after all result-set and size changes", () => {
  const state = {
    page: 3,
    pageSize: 50,
    sort: "name",
    q: "Ada",
    status: "active",
    filter: { combinator: "and", rules: [] },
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
  expect(clearListFilters(state, userListDefinition)).toStrictEqual({ pageSize: 50, sort: "name" });
});
it("only writes fresh successful pagination corrections and omits defaults", () => {
  const pagination = {
    page: 3,
    pageSize: 20,
    total: 45,
    pageCount: 3,
    hasNextPage: false,
    hasPreviousPage: true,
  };
  expect(
    getPaginationCorrection({ page: 99 }, pagination, userListDefinition, {
      isPlaceholderData: true,
      isSuccess: true,
      currentSearch: { page: 99 },
    }),
  ).toBeUndefined();
  expect(
    getPaginationCorrection({ page: 99 }, pagination, userListDefinition, {
      isPlaceholderData: false,
      isSuccess: false,
      currentSearch: { page: 99 },
    }),
  ).toBeUndefined();
  expect(
    getPaginationCorrection({ page: 99 }, pagination, userListDefinition, {
      isPlaceholderData: false,
      isSuccess: true,
      currentSearch: { page: 99 },
    }),
  ).toStrictEqual({ page: 3 });
  expect(
    getPaginationCorrection({ page: 3 }, pagination, userListDefinition, {
      isPlaceholderData: false,
      isSuccess: true,
      currentSearch: { page: 3 },
    }),
  ).toBeUndefined();
  expect(
    getPaginationCorrection(
      { page: 9, pageSize: 50 },
      { ...pagination, page: 1, pageSize: 20 },
      userListDefinition,
      { isPlaceholderData: false, isSuccess: true, currentSearch: { page: 9, pageSize: 50 } },
    ),
  ).toStrictEqual({});
});
it("keeps a new valid raw URL while an old match is still rendered and normalizes invalid raw values against that raw URL", () => {
  expect(getListSearchCorrection({ q: "New" }, userListDefinition)).toBeUndefined();
  expect(getListSearchCorrection({ q: "New", pageSize: 999 }, userListDefinition)).toStrictEqual({
    q: "New",
  });
  expect(
    getPaginationCorrection(
      { page: 99, q: "Old" },
      { page: 3, pageSize: 20, total: 45, pageCount: 3, hasNextPage: false, hasPreviousPage: true },
      userListDefinition,
      { isPlaceholderData: false, isSuccess: true, currentSearch: { page: 2, q: "New" } },
    ),
  ).toBeUndefined();
});
it("keeps three sorting stages through URL validation even when descending matches the declaration default", () => {
  const schema = createListSearchSchema(userListDefinition);
  const fields = ["name", "createdAt"] as const;
  expect(fields).toHaveLength(2);
  for (const field of fields) {
    let search = schema.parse({});
    const stages: (string | undefined)[] = [];
    for (let step = 0; step < 3; step++) {
      search = schema.parse({ ...search, sort: getNextSort(search.sort, field) });
      stages.push(search.sort);
    }
    expect(stages).toStrictEqual([field, `-${field}`, undefined]);
    expect(search).not.toHaveProperty("sort");
  }
});
