import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";

import { clearTabsCache, readTabsCache, writeTabsCache } from "./tabs-storage.util.ts";

const ACCOUNT_ID = "019a17e4-3c4b-7000-8000-000000000001";
const data = new Map<string, string>();

beforeEach(() => {
  data.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("stores only the version, account and ordered addresses", () => {
  const tabs = [
    { path: "/", href: "/?view=all" },
    { path: "/a", href: "/a?page=2#top" },
  ];
  writeTabsCache(ACCOUNT_ID, tabs);
  expect(JSON.parse(data.get(TABS_STORAGE_KEY) ?? "null")).toStrictEqual({
    version: 1,
    accountId: ACCOUNT_ID,
    tabs,
  });
  expect(readTabsCache(ACCOUNT_ID)).toStrictEqual(tabs);
  expect(readTabsCache("019a17e4-3c4b-7000-8000-000000000002")).toStrictEqual([]);
});

it("filters foreign, guest and API addresses without losing valid records", () => {
  const valid = { path: "/a", href: "/a?page=2#top" };
  const invalid = [
    { path: "/", href: "//evil.example" },
    { path: "/", href: "https://evil.example" },
    { path: "/sign-in", href: "/sign-in" },
    { path: "/Reset-Password/", href: "/Reset-Password/" },
    { path: "/api", href: "/api" },
    { path: "/api/rpc/account/me", href: "/api/rpc/account/me" },
    { path: "/x", href: "/x", title: "Do not restore titles" },
    null,
  ];
  expect(invalid).toHaveLength(8);
  data.set(
    TABS_STORAGE_KEY,
    JSON.stringify({ version: 1, accountId: ACCOUNT_ID, tabs: [valid, ...invalid] }),
  );
  expect(readTabsCache(ACCOUNT_ID)).toStrictEqual([valid]);
});

it("ignores old, malformed and unsupported envelopes", () => {
  const invalid = [
    "broken",
    "null",
    "[]",
    JSON.stringify({ version: 0, accountId: ACCOUNT_ID, tabs: [] }),
    JSON.stringify({ version: 1, accountId: ACCOUNT_ID, tabs: [], active: "/" }),
  ];
  expect(invalid).toHaveLength(5);
  for (const value of invalid) {
    data.set(TABS_STORAGE_KEY, value);
    expect(readTabsCache(ACCOUNT_ID)).toStrictEqual([]);
  }
});

it("clears only its own key and tolerates unavailable browser storage", () => {
  data.set("unrelated", "keep");
  writeTabsCache(ACCOUNT_ID, [{ path: "/", href: "/" }]);
  clearTabsCache();
  expect(data.get(TABS_STORAGE_KEY)).toBeUndefined();
  expect(data.get("unrelated")).toBe("keep");
  vi.stubGlobal("sessionStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  });
  expect(readTabsCache(ACCOUNT_ID)).toStrictEqual([]);
  expect(() => writeTabsCache(ACCOUNT_ID, [])).not.toThrow();
  expect(() => clearTabsCache()).not.toThrow();
});
