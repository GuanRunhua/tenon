import { expect, it } from "vite-plus/test";

import { createTabsState, reduceTabsState } from "./tabs-state.util.ts";

it("retains an entity title across visits and clears it only for its close or explicit refresh", () => {
  let state = createTabsState([
    { path: "/a", href: "/a" },
    { path: "/b", href: "/b" },
  ]);
  state = reduceTabsState(state, { type: "title", path: "/a", title: "Entity A" });
  state = reduceTabsState(state, { type: "open", tab: { path: "/b", href: "/b?q=last" } });
  expect(state.titles).toStrictEqual({ "/a": "Entity A" });
  state = reduceTabsState(state, { type: "clear-title", path: "/a" });
  expect(state.titles).toStrictEqual({});
  expect(state.refreshEpoch).toBe(0);
  state = reduceTabsState(state, { type: "refresh" });
  expect(state.refreshEpoch).toBe(1);
  state = reduceTabsState(state, { type: "title", path: "/b", title: "Entity B" });
  state = reduceTabsState(state, { type: "close", paths: ["/b", "/"] });
  expect(state.tabs.map((tab) => tab.path)).toStrictEqual(["/", "/a"]);
  expect(state.titles).toStrictEqual({});
});

it("does not register titles for Home or a closed page and reuses unchanged snapshots", () => {
  const state = createTabsState([{ path: "/a", href: "/a" }]);
  expect(reduceTabsState(state, { type: "title", path: "/", title: "Welcome" })).toBe(state);
  expect(reduceTabsState(state, { type: "title", path: "/closed", title: "Late entity" })).toBe(
    state,
  );
  expect(reduceTabsState(state, { type: "open", tab: { path: "/a", href: "/a" } })).toBe(state);
  const named = reduceTabsState(state, { type: "title", path: "/a", title: "Entity A" });
  expect(reduceTabsState(named, { type: "title", path: "/a", title: "Entity A" })).toBe(named);
  expect(
    reduceTabsState(named, { type: "title", path: "/a", title: undefined }).titles,
  ).toStrictEqual({});
});
