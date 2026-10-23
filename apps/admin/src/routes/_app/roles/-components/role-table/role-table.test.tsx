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
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { roleTableConfig } from "#/routes/_app/-instances/role-table-config.instance.ts";
import type { RoleOperation } from "#/routes/_app/roles/-utils/role-menu-items.util.ts";
import { Route as RolesRoute } from "#/routes/_app/roles/index.tsx";
import { roleSearchConfig } from "@tenon/contracts";
import type { Role } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

import { RoleTable } from "./role-table.tsx";

const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
const ROLE: Role = {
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
};
const DELETED_ROLE: Role = {
  ...ROLE,
  id: "019a17e4-3c4b-7000-8000-000000000011",
  key: "retired",
  name: { en: "Retired" },
  status: "deleted",
  memberCount: 0,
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
  vi.unstubAllGlobals();
});
// Native router, query, columns and settings exercise the real presentation/cache boundary.
async function mount() {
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
  const page = createRoute({ getParentRoute: () => app, path: "roles", component: PageView });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ["/roles"] }),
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
  await vi.waitFor(() => expect(container.querySelector("tbody")?.textContent).toContain(ROLE.key));
  return { container, request, i18n, onAction };
}
it.each([false, true])(
  "preserves name-column settings (hidden=%s) across language changes without refetch/storage rewrites",
  async (hidden) => {
    const storageKey = `tenon.table:${OWNER}:roles`;
    const saved = JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      order: ["name", "key", "status", "createdAt", "permissions", "memberCount", "actions"],
      hidden: ["status", ...(hidden ? ["name"] : [])],
      pinning: { start: ["name"], end: ["actions"] },
      sizes: { name: 333 },
      grow: { name: 0 },
      resized: ["name"],
      density: "compact",
      enableColumnResizing: true,
    });
    localStorage.setItem(storageKey, saved);
    const write = vi.spyOn(Storage.prototype, "setItem");
    const { container, request, i18n, onAction } = await mount();
    const table = container.querySelector("table");
    const nameCell = container.querySelector(`[title="${ROLE.name.en}"]`);
    const trigger = container.querySelector<HTMLButtonElement>(`[data-row-action-id="${ROLE.id}"]`);
    expect(Boolean(nameCell)).toBe(!hidden);
    expect(trigger?.getAttribute("aria-label")).toContain(`${ROLE.name.en} (${ROLE.key})`);
    const nameHeader = Array.from(table?.querySelectorAll("thead th") ?? []).find(
      (header) => header.textContent === "Name",
    );
    expect(nameHeader?.getAttribute("aria-sort")).toBe(hidden ? undefined : null);
    expect(nameHeader?.querySelector('[aria-haspopup="dialog"]')).toBe(hidden ? undefined : null);
    expect(table?.style.getPropertyValue("--col-1-size")).toBe("333px");
    expect(nameCell?.closest<HTMLTableCellElement>("td")?.style.position).toBe(
      hidden ? undefined : "sticky",
    );
    expect(table?.getAttribute("data-density")).toBe("compact");

    expect(container.querySelector("strong")).toBeNull();
    expect(roleSearchConfig.search).toStrictEqual(["key", "name"]);
    expect(roleSearchConfig.sort).toStrictEqual(["key", "createdAt"]);
    expect(roleSearchConfig.filters).not.toHaveProperty("name");
    await act(async () => {
      await i18n.changeLanguage("zh-CN");
    });
    expect(request).toHaveBeenCalledOnce();
    const translatedTrigger = container.querySelector<HTMLButtonElement>(
      `[data-row-action-id="${ROLE.id}"]`,
    );
    expect(translatedTrigger?.getAttribute("aria-label")).toContain(
      `${ROLE.name["zh-CN"]} (${ROLE.key})`,
    );
    expect(container.querySelector(`[title="${ROLE.name["zh-CN"]}"]`)?.textContent).toBe(
      hidden ? undefined : ROLE.name["zh-CN"],
    );
    expect(localStorage.getItem(storageKey)).toBe(saved);
    expect(write).not.toHaveBeenCalled();
    await act(async () => translatedTrigger?.click());
    const edit = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (item) => item.textContent === "编辑",
    );
    if (!edit) {
      throw new Error("Expected translated edit action");
    }
    await act(async () => edit.click());
    expect(onAction).toHaveBeenCalledWith("update", ROLE);
  },
);

// The real Roles page beside a stand-in log route that records the address it was opened with.
async function mountRolesPage(permissions: readonly Permission[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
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
    }),
  );
  const i18n = createI18n();
  await i18n.loadNamespaces(["role", "user"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const page = RolesRoute.options.component;
  if (!page) {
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
    component: Outlet,
  });
  const roles = createRoute({
    getParentRoute: () => app,
    path: "roles",
    validateSearch: RolesRoute.options.validateSearch,
    component: page,
  });
  const auditLogs = createRoute({
    getParentRoute: () => app,
    path: "audit-logs",
    component: () => <p>Operation log page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles, auditLogs])]),
    history: createMemoryHistory({ initialEntries: ["/roles"] }),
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
    expect(container.querySelector("tbody")?.textContent).toContain(DELETED_ROLE.key),
  );
  return { container, router };
}

it("opens the operation log filtered to an active or deleted role only for log readers", async () => {
  const hidden = await mountRolesPage(["role.read"]);
  expect(hidden.container.querySelector("[data-row-action-id]")).toBeNull();
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();

  for (const role of [ROLE, DELETED_ROLE]) {
    const { container, router } = await mountRolesPage(["role.read", "auditLog.read"]);
    await act(async () =>
      container.querySelector<HTMLButtonElement>(`[data-row-action-id="${role.id}"]`)?.click(),
    );
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((item) => item.textContent)).toStrictEqual(["Operation log"]);
    await act(async () => items[0]?.click());
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/audit-logs"));
    expect({ ...router.state.location.search }).toStrictEqual({
      targetType: "role",
      targetId: role.id,
    });
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
  }
});
