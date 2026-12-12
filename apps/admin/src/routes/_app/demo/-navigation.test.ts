import { createMemoryHistory } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { projectNavigation } from "#/lib/utils/navigation-projection.util.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import { getCommittedPage, resolvePageTab } from "#/lib/utils/tabs-router.util.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

const GROUPS = {
  forms: ["input", "select", "number", "date-time", "tags", "cascader"],
  "advanced-forms": ["layout", "dependencies", "list", "steps", "dialog", "drawer"],
  table: ["row", "external", "multiple"],
  tree: ["tree", "tree-select"],
  display: ["descriptions", "value-text", "timeline", "json"],
  feedback: ["alert", "empty-result"],
  insights: ["statistic", "charts"],
  templates: ["detail", "settings", "wizard"],
};

const router = getRouter();
afterEach(() => {
  router.options.context.queryClient.clear();
  vi.unstubAllGlobals();
});

it("offers exactly the same 28 distinct pages through the menu, search and tab restoration", () => {
  const sections = buildNavigation(Object.values(router.routesById));
  const groups = sections.find((section) => section.id === "demo")?.items;
  const expected = Object.entries(GROUPS).map(([group, pages]) =>
    pages.map((page) => `/demo/${group}/${page}`),
  );
  expect(expected).toHaveLength(8);
  expect(groups?.map((group) => group.children.map((item) => item.to))).toStrictEqual(expected);
  const pages = projectNavigation(sections, [], "vertical").pages.filter((item) =>
    item.to.startsWith("/demo/"),
  );
  expect(pages.map((item) => item.to)).toStrictEqual(expected.flat());
  expect(new Set(pages.map((item) => item.title)).size).toBe(28);
  for (const page of pages) {
    expect(resolvePageTab(router, page.to)).toStrictEqual({
      tab: { path: page.to, href: page.to },
      titleKey: page.title,
    });
  }
});

it("replaces legacy demo addresses once, preserving example anchors and table search without parent tabs", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  const addresses = [
    ["forms", "advanced-forms/layout"],
    ["forms#unknown", "advanced-forms/layout"],
    ["forms#foundation", "advanced-forms/layout"],
    ["forms#basic", "forms/input"],
    ["forms#select", "forms/select#select"],
    ["forms#autocomplete", "forms/select#autocomplete"],
    ["forms#number", "forms/number#number"],
    ["forms#slider", "forms/number#slider"],
    ["forms#time", "forms/date-time#time"],
    ["forms#date", "forms/date-time#date"],
    ["forms#date-range", "forms/date-time#date-range"],
    ["forms#date-time", "forms/date-time#date-time"],
    ["forms#date-time-range", "forms/date-time#date-time-range"],
    ["forms#tags", "forms/tags#tags"],
    ["forms#upload", "forms/tags#upload"],
    ["forms#cascader", "forms/cascader"],
    ["forms#steps", "advanced-forms/steps"],
    ["forms#dependencies", "advanced-forms/dependencies"],
    ["forms#list", "advanced-forms/list"],
    ["forms#overlay", "advanced-forms/dialog"],
    ["table?q=North&page=2", "table/row?q=North&page=2"],
    ["tree", "tree/tree"],
    ["tree#tree-select", "tree/tree-select"],
    ["display", "display/descriptions"],
    ["display#value-text", "display/value-text"],
    ["display#empty-result", "feedback/empty-result"],
    ["display#alert", "feedback/alert"],
    ["insights", "display/timeline"],
    ["insights#timeline", "display/timeline"],
    ["insights#json", "display/json"],
    ["insights#charts", "insights/charts"],
    ["insights#statistic", "insights/statistic"],
  ] as const;
  expect(addresses).toHaveLength(32);
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, {
    id: "019a17e4-3c4b-7000-8000-000000000094",
    name: "Reviewer",
    email: "review@example.test",
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: false,
    locale: "en",
    preferences: preferencesSchema.parse({}),
    permissions: [],
  });
  await router.load();
  for (const [from, to] of addresses) {
    const href = `/demo/${from}`;
    expect(resolvePageTab(router, href)).toBeUndefined();
    const length = router.history.length;
    await router.navigate({ href });
    expect(router.state.location.href).toBe(`/demo/${to}`);
    expect(getCommittedPage(router.state)?.tab.href).toBe(`/demo/${to}`);
    expect(router.history.length).toBe(length + 1);
  }
});
