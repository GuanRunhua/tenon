import { describe, expect, it } from "vite-plus/test";

import {
  getTabsToClose,
  movePageTab,
  openPageTab,
  planTabClose,
  reorderPageTabs,
} from "./tabs.util.ts";

const HOME = { path: "/", href: "/" };
const A = { path: "/a", href: "/a?page=2#row" };
const B = { path: "/b", href: "/b" };
const C = { path: "/c", href: "/c" };
const TABS = [HOME, A, B, C];

describe("page tab rules", () => {
  it("keeps one Home first, appends new paths and only updates an existing path's last href", () => {
    expect(openPageTab([], A)).toStrictEqual([HOME, A]);
    expect(openPageTab([HOME, A], B)).toStrictEqual([HOME, A, B]);
    expect(openPageTab(TABS, { ...A, href: "/a?page=3#next" })).toStrictEqual([
      HOME,
      { ...A, href: "/a?page=3#next" },
      B,
      C,
    ]);
    expect(openPageTab(TABS, { ...HOME, href: "/?view=all" })).toStrictEqual([
      { ...HOME, href: "/?view=all" },
      A,
      B,
      C,
    ]);
    expect(openPageTab(TABS, A)).toBe(TABS);
  });

  it("restores Home first when opening into a list that lacks it, without dropping a tab", () => {
    expect(openPageTab([A], B)).toStrictEqual([HOME, A, B]);
    expect(openPageTab([A, B], HOME)).toStrictEqual([HOME, A, B]);
  });

  it("selects the surviving right neighbor, then left, only when the active tab closes", () => {
    expect(planTabClose(TABS, "/a", ["/a", "/b"])).toStrictEqual({
      paths: ["/a", "/b"],
      destination: C,
    });
    expect(planTabClose(TABS, "/c", ["/b", "/c"])).toStrictEqual({
      paths: ["/b", "/c"],
      destination: A,
    });
    expect(planTabClose(TABS, "/b", ["/", "/a", "/missing"])).toStrictEqual({
      paths: ["/a"],
      destination: undefined,
    });
    expect(planTabClose(TABS, "/c", ["/a", "/b", "/c"])).toStrictEqual({
      paths: ["/a", "/b", "/c"],
      destination: HOME,
    });
  });

  it("derives menu ranges from the operated tab and always protects Home", () => {
    expect(getTabsToClose(TABS, "/b", "left")).toStrictEqual(["/a"]);
    expect(getTabsToClose(TABS, "/b", "right")).toStrictEqual(["/c"]);
    expect(getTabsToClose(TABS, "/b", "others")).toStrictEqual(["/a", "/c"]);
    expect(getTabsToClose(TABS, "/", "one")).toStrictEqual([]);
    expect(getTabsToClose(TABS, "/", "all")).toStrictEqual(["/a", "/b", "/c"]);
    expect(getTabsToClose(TABS, "/missing", "all")).toStrictEqual([]);
  });

  it("allows a complete non-Home permutation and rejects missing, duplicated or foreign identities", () => {
    expect(reorderPageTabs(TABS, ["/c", "/a", "/b"])).toStrictEqual([HOME, C, A, B]);
    const invalid = [
      ["/", "/a", "/b"],
      ["/a", "/a", "/b"],
      ["/a", "/b"],
      ["/a", "/b", "/x"],
    ];
    expect(invalid).toHaveLength(4);
    for (const order of invalid) {
      expect(reorderPageTabs(TABS, order)).toBe(TABS);
    }
    expect(reorderPageTabs(TABS, ["/a", "/b", "/c"])).toBe(TABS);
  });

  it("moves only one position inside the non-Home range", () => {
    expect(movePageTab(TABS, "/b", -1)).toStrictEqual([HOME, B, A, C]);
    expect(movePageTab(TABS, "/a", 1)).toStrictEqual([HOME, B, A, C]);
    expect(movePageTab(TABS, "/a", -1)).toBe(TABS);
    expect(movePageTab(TABS, "/", 1)).toBe(TABS);
    expect(movePageTab(TABS, "/c", 1)).toBe(TABS);
  });
});
