// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { Route as UsersRoute } from "#/routes/_app/users/index.tsx";
import { userSearchConfig } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import { UserTable } from "./user-table.tsx";

const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
const PAGE: z.output<typeof userSearchConfig.offsetOutput> = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000002",
      name: "A Person",
      email: "person@example.test",
      status: "active",
      isSuperAdmin: false,
      twoFactorEnabled: false,
      roles: [],
      lastSignInAt: null,
      createdAt: "2026-10-07T00:00:00Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
// Real account/ability context and native query state verify the module's public composite wiring.
async function mount(
  response: z.output<typeof userSearchConfig.offsetOutput> = PAGE,
  syncToUrl = false,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const i18n = createI18n();
  await i18n.loadNamespaces("user");
  const queryClient = new QueryClient();
  cache = queryClient;
  // The Users declaration with a fixed response, so each mount controls exactly what it shows.
  const binding = defineTableConfig(userSearchConfig, {
    queryOptions: () => ({
      queryKey: ["user-table-fixture"],
      queryFn: async () => response,
      initialData: response,
      staleTime: Infinity,
    }),
  });
  let controller: TableSearchController<typeof binding> | undefined;
  function PageView() {
    const table = useTableSearch(binding, { syncToUrl });
    useEffect(() => {
      controller = table;
    }, [table]);
    return <UserTable table={table} onAction={() => {}} />;
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { id: OWNER },
      ability: defineAbilityFor(["user.read", "user.update"]),
    }),
    component: Outlet,
  });
  const page = createRoute({
    getParentRoute: () => app,
    path: "users",
    validateSearch: UsersRoute.options.validateSearch,
    component: PageView,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  return {
    container,
    i18n,
    router,
    input: () => controller?.input,
    setFilter: async (filter: Parameters<NonNullable<typeof controller>["setFilter"]>[0]) => {
      if (!controller) {
        throw new Error("Expected mounted User-list controller");
      }
      await controller.setFilter(filter);
    },
    setKeyword: async (q: string) => {
      if (!controller) {
        throw new Error("Expected the Users controller");
      }
      await controller.setSearch({ q });
    },
  };
}
it("includes wide trailing residual space in unpinned Actions while retaining manual and base widths", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1658);
  const saved = JSON.stringify({
    version: 1,
    savedAt: Date.now(),
    sizes: {
      name: 372.5,
      email: 311.5,
      status: 202.5,
      createdAt: 196.5,
      lastSignInAt: 192,
      roles: 240,
      actions: 96,
    },
    resized: ["name", "email", "status", "createdAt", "lastSignInAt", "roles"],
    hidden: ["twoFactorEnabled"],
    pinning: { start: [], end: [] },
  });
  localStorage.setItem(`tenon.table:${OWNER}:users`, saved);
  const write = vi.spyOn(Storage.prototype, "setItem");
  const { container } = await mount();
  const table = container.querySelector("table");
  expect(table?.querySelectorAll("colgroup col")).toHaveLength(8);
  expect(table?.querySelectorAll("thead th")).toHaveLength(7);
  expect(table?.querySelectorAll("tbody td")).toHaveLength(7);
  expect(table?.querySelector("thead th:last-child")?.getAttribute("colspan")).toBe("2");
  expect(table?.querySelector("tbody td:last-child")?.getAttribute("colspan")).toBe("2");
  expect(table?.querySelector("[data-spacer]")).toBeNull();
  expect(
    [0, 1, 2, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["372.5px", "311.5px", "202.5px", "196.5px", "192px", "240px", "96px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1611px");
  expect(container.querySelector('[role="separator"][aria-label="Resize Actions"]')).toBeNull();
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toBe(saved);
  expect(write).not.toHaveBeenCalled();
});

// Native Select choices exercise the generated boolean editor, including its portalled options.
async function selectTwoFactor(value: string, scope: Document | HTMLElement = document) {
  const native = [...scope.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (input) => input.labels?.[0]?.textContent?.replaceAll("\u2060", "").replace(/:$/, "") === "2FA",
  );
  const trigger = native ?? scope.querySelector<HTMLButtonElement>('button[aria-label="2FA"]');
  if (!trigger) {
    throw new Error("Expected the 2FA select");
  }
  await act(async () => {
    if (native) {
      native.focus();
      native.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
      );
    } else {
      trigger.click();
    }
  });
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === value,
  );
  if (!option) {
    throw new Error(`Expected 2FA choice ${value}`);
  }
  await act(async () => option.click());
  if (native) {
    await act(async () =>
      native.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
  }
}

it("presents enabled/off 2FA without sort and keeps boolean false through quick, Normal, builder and URL filters", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const fixture = await mount({ ...PAGE, items: [{ ...item, twoFactorEnabled: true }] }, true);
  const { container, i18n, router } = fixture;
  expect(container.querySelector("tbody td:nth-child(4)")?.textContent).toBe("Enabled");
  expect(container.querySelector('button[aria-label^="Sort 2FA"]')).toBeNull();
  const quick = container.querySelector<HTMLButtonElement>('button[aria-label="Filter 2FA"]');
  if (!quick) {
    throw new Error("Expected generated 2FA quick filter");
  }
  await act(async () => quick.click());
  await selectTwoFactor("Off");
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Apply")
      ?.click(),
  );
  await vi.waitFor(() => expect(router.state.location.search.twoFactorEnabled).toBe(false));
  expect(fixture.input()?.filter?.rules).toStrictEqual([
    { field: "twoFactorEnabled", operator: "=", value: false },
  ]);
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]')?.click(),
  );
  await selectTwoFactor("Yes", container);
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Search")
      ?.click(),
  );
  await vi.waitFor(() => expect(router.state.location.search.twoFactorEnabled).toBe(true));
  await selectTwoFactor("No", container);
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((button) => button.textContent === "Condition builder")
      ?.click(),
  );
  await vi.waitFor(() =>
    expect(container.querySelector('button[title="Add rule"]')).not.toBeNull(),
  );
  await act(async () =>
    [...container.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
      .find((button) => button.textContent === "Apply")
      ?.click(),
  );
  await vi.waitFor(() => expect(router.state.location.search.filter).toBeDefined());
  expect(router.state.location.search).not.toHaveProperty("twoFactorEnabled");
  expect(fixture.input()?.filter?.rules).toStrictEqual([
    { field: "twoFactorEnabled", operator: "=", value: false },
  ]);
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(container.querySelector("tbody td:nth-child(4)")?.textContent).toBe("已启用");
  expect(container.textContent).toContain("未启用");
});

it("declares the approved fixed widths and visible localized default end-pinned actions", async () => {
  const { container, i18n } = await mount();
  const table = container.querySelector("table");
  expect(
    [0, 1, 2, 3, 4, 5, 6, 7].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["280px", "280px", "208px", "144px", "192px", "192px", "240px", "96px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1632px");
  expect(container.querySelector("thead th:last-child")?.textContent).toBe("Actions");
  expect(container.querySelector("thead th:last-child .sr-only")).toBeNull();
  expect(container.querySelector("tbody td:last-child")?.getAttribute("style")).toContain("sticky");
  expect(container.querySelector('[role="separator"][aria-label="Resize Actions"]')).toBeNull();
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(container.querySelector("thead th:last-child")?.textContent).toBe("操作");
  expect(container.querySelector("thead th:last-child .sr-only")).toBeNull();
});
it("enables the shared view tools and fullscreen without replacing Users cells", async () => {
  const { container, i18n } = await mount();
  const group = container.querySelector('fieldset[aria-label="Table view tools"]');
  expect(
    Array.from(group?.querySelectorAll("button") ?? [], (button) =>
      button.getAttribute("aria-label"),
    ),
  ).toStrictEqual(["Refresh", "Settings", "Full screen"]);
  const toggle = container.querySelector('button[aria-label="Full screen"]');
  const name = container.querySelector("tbody td");
  if (!(toggle instanceof HTMLElement)) {
    throw new Error("Expected the Users fullscreen control");
  }
  await act(async () => toggle.click());
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("tbody td")).toBe(name);
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(toggle.getAttribute("aria-label")).toBe("退出全屏");
  await act(async () => toggle.click());
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
});
it("uses account-scoped Users storage and keeps name/actions unhideable", async () => {
  const { container } = await mount();
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')?.click(),
  );
  expect(
    document
      .querySelector('[data-column-id="name"] [role="checkbox"]')
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  expect(
    document
      .querySelector('[data-column-id="actions"] [role="checkbox"]')
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
  await act(async () =>
    document.querySelector<HTMLElement>('[data-column-id="email"] [role="checkbox"]')?.click(),
  );
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toBeNull();
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Save")
      ?.click(),
  );
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toContain('"hidden":["email"]');
});

it("uses shared created/status cells and highlights custom name/email without changing widths", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const { container, i18n, setKeyword } = await mount({
    ...PAGE,
    items: [{ ...item, status: "disabled" }],
  });
  await act(async () => {
    await setKeyword("pErSoN");
  });
  expect(
    Array.from(container.querySelectorAll("tbody mark"), (node) => node.textContent),
  ).toStrictEqual(["Person", "person"]);
  const badge = container.querySelector('tbody [data-slot="badge"]');
  expect(badge?.textContent).toBe("Disabled");
  expect(badge?.classList.contains("text-destructive")).toBe(true);
  expect(badge?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(container.querySelector("tbody time")?.getAttribute("datetime")).toBe(
    "2026-10-07T00:00:00.000Z",
  );
  expect(container.querySelector("table")?.style.getPropertyValue("--col-4-size")).toBe("192px");
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(badge?.textContent).toBe("已禁用");
});

it("renders role summaries for user.read without granting assignment or role catalog reads", async () => {
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected the Users fixture");
  }
  const request = vi.spyOn(globalThis, "fetch");
  const { container, i18n } = await mount({
    ...PAGE,
    items: [
      {
        ...item,
        roles: [
          {
            id: "019a17e4-3c4b-7000-8000-000000000010",
            key: "reviewer",
            name: { en: "Reviewer", "zh-CN": "{{名字}} $t(other) <strong>审核</strong>" },
          },
        ],
      },
    ],
  });
  expect(
    Array.from(container.querySelectorAll("thead th"), (header) => header.textContent),
  ).toStrictEqual([
    "Name",
    "Email",
    "Status",
    "2FA",
    "Created at",
    "Last sign-in",
    "Roles",
    "Actions",
  ]);
  const trigger = container.querySelector<HTMLButtonElement>(`[data-row-action-id="${item.id}"]`);
  if (!trigger) {
    throw new Error("Expected the existing Users row menu");
  }
  await act(async () => trigger.click());
  expect(
    Array.from(document.querySelectorAll('[role="menuitem"]'), (menuItem) => menuItem.textContent),
  ).toStrictEqual(["Rename"]);
  expect(document.body.textContent).toContain("Reviewer");
  expect(document.body.textContent).not.toContain("Assign roles");
  expect(document.body.textContent).not.toContain("Resend setup email");
  const roleBadge = container.querySelector('[title="Reviewer (reviewer)"]');
  expect(roleBadge?.textContent).toBe("Reviewer (reviewer)");
  await act(async () => {
    await i18n.loadLanguages("zh-CN");
    await i18n.changeLanguage("zh-CN");
  });
  expect(
    container.querySelector('[title="{{名字}} $t(other) <strong>审核</strong> (reviewer)"]')
      ?.textContent,
  ).toBe("{{名字}} $t(other) <strong>审核</strong> (reviewer)");
  expect(container.querySelector("strong")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

// Active, deleted and protected rows: the read-only log entry ignores the write target rules.
const LOG_ROWS: z.output<typeof userSearchConfig.offsetOutput> = {
  items: [
    ...PAGE.items,
    {
      id: "019a17e4-3c4b-7000-8000-000000000003",
      name: "Deleted Person",
      email: "deleted@example.test",
      status: "deleted",
      isSuperAdmin: false,
      twoFactorEnabled: false,
      roles: [],
      lastSignInAt: null,
      createdAt: "2026-10-06T00:00:00Z",
    },
    {
      id: "019a17e4-3c4b-7000-8000-000000000004",
      name: "Protected Person",
      email: "protected@example.test",
      status: "active",
      isSuperAdmin: true,
      twoFactorEnabled: false,
      roles: [],
      lastSignInAt: null,
      createdAt: "2026-10-05T00:00:00Z",
    },
  ],
  pagination: { ...PAGE.pagination, total: 3 },
};

// The real Users page beside a stand-in log route that records the address it was opened with.
async function mountUsersPage(permissions: readonly Permission[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: LOG_ROWS }));
  const i18n = createI18n();
  await i18n.loadNamespaces(["user", "role"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const page = UsersRoute.options.component;
  if (!page) {
    throw new Error("Expected the Users page component");
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { id: OWNER, isSuperAdmin: false },
      ability: defineAbilityFor(permissions),
    }),
    component: Outlet,
  });
  const users = createRoute({
    getParentRoute: () => app,
    path: "users",
    validateSearch: UsersRoute.options.validateSearch,
    component: page,
  });
  const auditLogs = createRoute({
    getParentRoute: () => app,
    path: "audit-logs",
    component: () => <p>Operation log page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([users, auditLogs])]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() =>
    expect(container.querySelector("tbody")?.textContent).toContain("Protected Person"),
  );
  return { container, router };
}

it("opens the operation log filtered to any listed user only for log readers", async () => {
  const hidden = await mountUsersPage(["user.read"]);
  expect(hidden.container.querySelector("[data-row-action-id]")).toBeNull();
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();

  expect(LOG_ROWS.items).toHaveLength(3);
  for (const user of LOG_ROWS.items) {
    const { container, router } = await mountUsersPage(["user.read", "auditLog.read"]);
    await act(async () =>
      container.querySelector<HTMLButtonElement>(`[data-row-action-id="${user.id}"]`)?.click(),
    );
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((item) => item.textContent)).toStrictEqual(["Operation log"]);
    await act(async () => items[0]?.click());
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/audit-logs"));
    expect({ ...router.state.location.search }).toStrictEqual({
      targetType: "user",
      targetId: user.id,
    });
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
  }
});

it("derives nullable last-sign-in column metadata and localized Never from the public search config", async () => {
  const { container, i18n } = await mount();
  expect(container.querySelector("tbody td:nth-child(4)")?.textContent).toBe("Off");
  expect(container.querySelector("thead")?.textContent).toContain("Last sign-in");
  expect(container.querySelector("tbody")?.textContent).toContain("Never");
  expect(userSearchConfig.fields.lastSignInAt).toMatchObject({
    sort: true,
    search: true,
    valueType: "dateTime",
  });
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(container.querySelector("tbody td:nth-child(4)")?.textContent).toBe("未启用");
  expect(container.querySelector("tbody")?.textContent).toContain("从未");
});

it("reads a recorded last sign-in relatively, keeping the full time on hover", async () => {
  vi.setSystemTime(new Date("2026-10-07T03:30:00Z"));
  const item = PAGE.items[0];
  if (!item) {
    throw new Error("Expected a user row");
  }
  const { container, i18n } = await mount({
    ...PAGE,
    items: [{ ...item, lastSignInAt: "2026-10-07T01:00:00Z" }],
  });
  // Only the relative column carries a full-time title; the created date stays absolute.
  const times = container.querySelectorAll("tbody time");
  const lastSignIn = container.querySelector("tbody time[title]");
  expect(times).toHaveLength(2);
  expect(lastSignIn?.textContent).toBe("2 hours ago");
  expect(lastSignIn?.getAttribute("datetime")).toBe("2026-10-07T01:00:00.000Z");
  expect(lastSignIn?.getAttribute("title")).toMatch(/^Oct 7, 2026, /);
  await act(async () => i18n.changeLanguage("zh-CN"));
  expect(lastSignIn?.textContent).toBe("2小时前");
});

it("uses the generated last-sign-in header sort and preserves range/null conditions through the native User-list controller", async () => {
  const fixture = await mount();
  const sort = fixture.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Sort Last sign-in ascending"]',
  );
  if (!sort) {
    throw new Error("Expected generated last-sign-in sort control");
  }
  await act(async () => sort.click());
  expect(fixture.input()?.sort).toBe("lastSignInAt");
  await act(async () =>
    fixture.setFilter({
      combinator: "and",
      rules: [{ field: "lastSignInAt", operator: "between", value: ["2026-10-01", "2026-10-14"] }],
    }),
  );
  expect(fixture.input()).toMatchObject({
    sort: "lastSignInAt",
    filter: {
      combinator: "and",
      rules: [
        {
          field: "lastSignInAt",
          operator: "between",
          value: [new Date(2026, 9, 1).toISOString(), new Date(2026, 9, 15).toISOString()],
        },
      ],
    },
  });
  await act(async () =>
    fixture.setFilter({ combinator: "and", rules: [{ field: "lastSignInAt", operator: "null" }] }),
  );
  expect(fixture.input()?.filter).toMatchObject({
    rules: [{ field: "lastSignInAt", operator: "null" }],
  });
  await act(async () =>
    fixture.setFilter({
      combinator: "and",
      rules: [{ field: "lastSignInAt", operator: "notNull" }],
    }),
  );
  expect(fixture.input()?.filter).toMatchObject({
    rules: [{ field: "lastSignInAt", operator: "notNull" }],
  });
});
