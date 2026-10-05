import { HOME_TAB } from "#/lib/constants/tabs.constants.ts";
import type { PageTab, TabsAction, TabsState } from "#/lib/types/tabs.types.ts";

import { openPageTab, reorderPageTabs } from "./tabs.util.ts";

// Restored ordering always starts with one Home, even if the saved input omitted or moved it.
export function createTabsState(tabs: readonly PageTab[]): TabsState {
  return {
    tabs: tabs.reduce<readonly PageTab[]>(openPageTab, [HOME_TAB]),
    titles: {},
    refreshEpoch: 0,
  };
}

// One reducer owns tab, title and explicit-refresh changes; ordinary route or locale updates never refresh.
export function reduceTabsState(state: TabsState, action: TabsAction): TabsState {
  switch (action.type) {
    case "open": {
      const tabs = openPageTab(state.tabs, action.tab);
      return tabs === state.tabs ? state : { ...state, tabs };
    }
    case "close": {
      const removed = new Set(action.paths.filter((path) => path !== HOME_TAB.path));
      return {
        ...state,
        tabs: state.tabs.filter((tab) => !removed.has(tab.path)),
        titles: Object.fromEntries(
          Object.entries(state.titles).filter(([path]) => !removed.has(path)),
        ),
      };
    }
    case "reorder": {
      const tabs = reorderPageTabs(state.tabs, action.paths);
      return tabs === state.tabs ? state : { ...state, tabs };
    }
    case "title": {
      if (
        action.path === HOME_TAB.path ||
        !state.tabs.some((tab) => tab.path === action.path) ||
        state.titles[action.path] === action.title
      ) {
        return state;
      }
      const titles = { ...state.titles };
      if (action.title) {
        titles[action.path] = action.title;
      } else {
        delete titles[action.path];
      }
      return { ...state, titles };
    }
    case "clear-title": {
      if (!(action.path in state.titles)) {
        return state;
      }
      const titles = { ...state.titles };
      delete titles[action.path];
      return { ...state, titles };
    }
    case "refresh":
      return { ...state, refreshEpoch: state.refreshEpoch + 1 };
  }
}
