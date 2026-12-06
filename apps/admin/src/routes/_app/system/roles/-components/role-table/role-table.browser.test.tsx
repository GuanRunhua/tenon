import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { roleTableConfig } from "#/routes/_app/-instances/role-table-config.instance.ts";
import type { RoleOperation } from "#/routes/_app/system/roles/-utils/role-menu-items.util.ts";
import { Route } from "#/routes/_app/system/roles/index.tsx";
import { roleSearchConfig } from "@tenon/contracts";
import type { Role } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import { RoleTable } from "./role-table.tsx";

const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
const ROLE = {
  id: "019a17e4-3c4b-7000-8000-000000000010",
  key: "editors",
  name: {
    en: "{{name}} $t(other) <strong>Editor</strong>",
    "zh-CN": "{{名字}} $t(other) <strong>编辑</strong>",
  },
  status: "active",
  permissions: [],
  memberCount: 2,
  createdAt: "2026-10-01T00:00:00Z",
  version: 0,
} satisfies Role;
const DELETED_ROLE: Role = {
  ...ROLE,
  id: "019a17e4-3c4b-7000-8000-000000000011",
  key: "retired",
  name: { en: "Retired" },
  status: "deleted",
  memberCount: 0,
};
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});
// Native router, query, columns and settings exercise the real presentation/cache boundary.
async function renderDialog(width = 1280) {
  await page.viewport(width, 900);
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: {
        items: [ROLE],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 1,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    }),
  );
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  await i18n.loadLanguages("zh-CN");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const onAction = vi.fn<(operation: RoleOperation, role: Role) => void>();
  function PageView() {
    const table = useTableSearch(roleTableConfig, { syncToUrl: false });
    return <RoleTable table={table} actions={undefined} onAction={onAction} />;
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { id: OWNER, isSuperAdmin: true },
      ability: defineAbilityFor(["role.read", "user.read"]),
    }),
    component: Outlet,
  });
  const rolesPage = createRoute({
    getParentRoute: () => app,
    path: "system/roles",
    component: PageView,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([rolesPage])]),
    history: createMemoryHistory({ initialEntries: ["/system/roles"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const container = screen.container;
  await expect.poll(() => page.getByRole("region").query()?.textContent).toContain(ROLE.key);
  return { container, request, i18n, onAction };
}
// Reading an entry renews the cache's time of last use; compare the settings it keeps.
function parseSettingsWithoutSavedAt(entry: string | null) {
  const { savedAt: _savedAt, ...settings }: Record<string, unknown> = JSON.parse(entry ?? "{}");
  return settings;
}
it.each([false, true])(
  "preserves name-column settings (hidden=%s) across language changes without refetch/storage rewrites",
  async (hidden) => {
    const storageKey = `tenon.table:${OWNER}:roles`;
    const saved = JSON.stringify({
      version: 2,
      savedAt: Date.now(),
      order: ["name", "key", "status", "createdAt", "permissions", "memberCount", "actions"],
      hidden: ["status", ...(hidden ? ["name"] : [])],
      pinning: { start: ["name"], end: ["actions"] },
      sizes: { name: 333 },
      density: "compact",
    });
    localStorage.setItem(storageKey, saved);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const { container, request, i18n, onAction } = await renderDialog();
    // Mounting renews only the entry's time of last use.
    expect(write.mock.calls.filter(([key]) => key === storageKey)).toHaveLength(1);
    expect(parseSettingsWithoutSavedAt(localStorage.getItem(storageKey))).toStrictEqual(
      parseSettingsWithoutSavedAt(saved),
    );
    const renewed = localStorage.getItem(storageKey);
    write.mockClear();
    const table = page.getByRole("table").element();
    const nameCell = page.getByText(ROLE.name.en, { exact: true }).query();
    const trigger = page
      .getByRole("button", { name: `Actions for ${ROLE.name.en} (${ROLE.key})`, exact: true })
      .element();
    expect(Boolean(nameCell)).toBe(!hidden);
    expect(trigger?.getAttribute("aria-label")).toContain(`${ROLE.name.en} (${ROLE.key})`);
    const nameHeader = page.getByText("Name", { exact: true }).query()?.closest("th");
    expect(nameHeader?.getAttribute("aria-sort")).toBe(hidden ? undefined : null);
    expect(nameHeader?.querySelector('[aria-haspopup="dialog"]')).toBe(hidden ? undefined : null);
    expect(table?.style.getPropertyValue("--col-1-size")).toBe("333px");
    // The saved size is the name column's rendered width.
    expect(nameHeader?.getBoundingClientRect().width).toBe(hidden ? undefined : 333);
    expect(
      nameCell ? getComputedStyle(nameCell.closest("td") ?? nameCell).position : undefined,
    ).toBe(hidden ? undefined : "sticky");
    expect(table?.getAttribute("data-density")).toBe("compact");

    expect(container.querySelector("strong")).toBeNull();
    expect(roleSearchConfig.keywordFields).toStrictEqual(["key", "name"]);
    expect(roleSearchConfig.sort).toStrictEqual(["key", "createdAt"]);
    expect(roleSearchConfig.filters).not.toHaveProperty("name");
    await i18n.changeLanguage("zh-CN");
    await expect
      .element(
        page.getByRole("button", {
          name: `${ROLE.name["zh-CN"]} (${ROLE.key}) 的操作`,
          exact: true,
        }),
      )
      .toBeVisible();
    const translatedTrigger = page
      .getByRole("button", { name: `${ROLE.name["zh-CN"]} (${ROLE.key}) 的操作`, exact: true })
      .element();
    expect(translatedTrigger?.getAttribute("aria-label")).toContain(
      `${ROLE.name["zh-CN"]} (${ROLE.key})`,
    );
    expect(page.getByText(ROLE.name["zh-CN"], { exact: true }).query()?.textContent).toBe(
      hidden ? undefined : ROLE.name["zh-CN"],
    );
    // A language-only read or settings write would start from an effect after the commit; one real
    // input round trip lets it land before the counts are read.
    await userEvent.hover(document.body);
    expect(request).toHaveBeenCalledOnce();
    expect(localStorage.getItem(storageKey)).toBe(renewed);
    expect(write).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: new RegExp("^.*" + ROLE.key) }));
    await userEvent.click(page.getByRole("menuitem", { name: "编辑", exact: true }));
    expect(onAction).toHaveBeenCalledWith("update", ROLE);
  },
);

it("titles each phone card with the role's name rather than its key", async () => {
  await renderDialog(390);
  await expect
    .element(page.getByRole("article", { name: ROLE.name.en, exact: true }))
    .toBeVisible();
  expect(page.getByRole("table").query()).toBeNull();
});

// The real Roles page in the application's dialog provider. A role's history reads as empty;
// `historyReads` collects the IDs it was read for.
async function renderRolesPage(permissions: readonly Permission[]) {
  const historyReads: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).endsWith("/auditLog/list")) {
      historyReads.push(
        JSON.parse(typeof init?.body === "string" ? init.body : "null").json.targetId,
      );
      return Response.json({
        json: {
          items: [],
          pagination: {
            pageSize: 50,
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            endCursor: null,
          },
        },
      });
    }
    return Response.json({
      json: {
        items: [ROLE, DELETED_ROLE],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 2,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
  });
  const i18n = createI18n();
  await i18n.loadNamespaces(["role", "user", "audit-log"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const pageComponent = Route.options.component;
  if (!pageComponent) {
    throw new Error("Expected the Roles page component");
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { id: OWNER, isSuperAdmin: false },
      ability: defineAbilityFor(permissions),
    }),
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const roles = createRoute({
    getParentRoute: () => app,
    path: "system/roles",
    validateSearch: Route.options.validateSearch,
    component: pageComponent,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles])]),
    history: createMemoryHistory({ initialEntries: ["/system/roles"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  const container = screen.container;
  await expect
    .poll(() => page.getByRole("region").query()?.textContent)
    .toContain(DELETED_ROLE.key);
  return { container, router, historyReads };
}

it("opens an active or deleted role's history beside the list only for log readers", async () => {
  await renderRolesPage(["role.read"]);
  await expect.element(page.getByRole("button", { name: /^Actions for / })).not.toBeInTheDocument();
  await screen?.unmount();

  for (const role of [ROLE, DELETED_ROLE]) {
    const { router, historyReads } = await renderRolesPage(["role.read", "auditLog.read"]);
    await userEvent.click(
      page.getByRole("button", { name: `Actions for ${role.name.en} (${role.key})`, exact: true }),
    );
    await expect.element(page.getByRole("menu")).toBeVisible();
    const items = page.getByRole("menuitem").elements();
    expect(items.map((item) => item.textContent)).toStrictEqual(["Operation log"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Operation log", exact: true }));
    const drawer = page.getByRole("dialog", { name: `Operation log · ${role.name.en}` });
    await expect.element(drawer).toBeVisible();
    await expect.element(drawer.getByText(role.key, { exact: true })).toBeVisible();
    await expect.element(drawer.getByText("No operation records yet")).toBeVisible();
    expect(router.state.location.pathname).toBe("/system/roles");
    expect(historyReads).toStrictEqual([role.id]);
    await screen?.unmount();
  }
});
