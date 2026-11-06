import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import {
  cleanupTable,
  DEFINITION,
  FOREIGN,
  href,
  renderTable,
  resetRequests,
} from "#test/table-search.tsx";

beforeEach(() => {
  resetRequests();
});
afterEach(() => {
  cleanupTable();
});

it("composes memory updates against current state, keeps instances independent and never writes URL state", async () => {
  const { table, router, history, navigate } = await renderTable({
    memory: true,
    second: true,
    initialHref: href({ ...FOREIGN, page: "broken", pageSize: 999, q: "URL only" }),
  });
  expect(table().search).toStrictEqual({});
  expect(table().input).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 50,
    sort: "title",
  });
  const originalHref = history.location.href;
  const initial = table();
  // Every call comes from the same rendered controller before any of them commits.
  void initial.setSearch({ status: "queued" });
  void initial.setSearch({ enabled: false });
  void initial.setSearch({ rank: 0 });
  void initial.setSearch({ code: "" });
  void initial.setSearch({ q: "Local" });
  void initial.setSearch({ page: 3 });
  await expect
    .poll(() => table().search)
    .toStrictEqual({
      status: "queued",
      enabled: false,
      rank: 0,
      code: "",
      q: "Local",
      page: 3,
    });
  expect(table("second").search).toStrictEqual({});
  expect(history.location.href).toBe(originalHref);
  expect(history.length).toBe(1);
  expect(navigate).not.toHaveBeenCalled();
  void initial.setSearch({ status: "ready" });
  await expect.poll(() => table().search.status).toBe("ready");
  expect(table().search).not.toHaveProperty("page");
  const current = table();
  void current.replaceSearch({ q: "Replaced", sort: "-priority", pageSize: 100 });
  void current.clearFilters();
  await expect.poll(() => table().search).toStrictEqual({ sort: "-priority", pageSize: 100 });
  expect(navigate).not.toHaveBeenCalled();
  expect(router.parseLocation(history.location).search.page).toBe("broken");
});

it("retains mounted memory through unrelated navigation and Back/Forward, then resets on remount", async () => {
  const { table, router, history, navigate } = await renderTable({ memory: true });
  void table().setSearch({ q: "Local", rank: 0 });
  await expect.poll(() => table().search).toStrictEqual({ q: "Local", rank: 0 });
  const memory = table().search;
  await router.navigate({ href: href({ ...FOREIGN, q: "Other URL" }, "/teams/a/records/two") });
  await expect.poll(() => router.state.location.pathname).toBe("/teams/a/records/two");
  expect(table().search).toBe(memory);
  history.back();
  await expect.poll(() => router.state.location.pathname).toBe("/teams/a/records/one");
  expect(table().search).toBe(memory);
  history.forward();
  await expect.poll(() => router.state.location.pathname).toBe("/teams/a/records/two");
  expect(table().search).toBe(memory);
  expect(navigate).toHaveBeenCalledOnce();
  await router.navigate({ href: "/outside" });
  const before = table();
  await router.navigate({ href: href({ ...FOREIGN, q: "Ignored on remount" }) });
  // The remounted list renders a new controller with fresh memory.
  await expect.poll(() => table()).not.toBe(before);
  expect(table().search).toStrictEqual({});
});

it("rejects an invalid numeric filter without replacing the applied source", async () => {
  const { table } = await renderTable({ memory: true });
  const filter = {
    combinator: "and" as const,
    rules: [{ field: "priority" as const, operator: ">=" as const, value: "invalid" }],
  };
  // The existing contract types correlate field names, not each field/value pair; runtime validation is authoritative.
  expect(() => table().setSearch({ q: "Keep", filter })).toThrow(/expected number/);
  expect(table().search).toStrictEqual({});
  expect(table().input).not.toHaveProperty("filter");
  expect(DEFINITION.offsetInput.safeParse({ filter }).success).toBe(false);
});
