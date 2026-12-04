import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { z } from "zod";

import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import type { TableSearchController } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { useTableSearch } from "#/components/tenon/tenon-table/hooks/use-table-search.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { UserTable } from "#/routes/_app/system/users/-components/user-table/user-table.tsx";
import { Route } from "#/routes/_app/system/users/index.tsx";
import { userSearchConfig } from "@tenon/contracts";
import type { auditLogSearchConfig } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

export const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
export const PAGE: z.output<typeof userSearchConfig.offsetOutput> = {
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
      version: 0,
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
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
export async function cleanupUserTable() {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
}
// Real account/ability context and native query state verify the module's public composite wiring.
export async function renderUserTable(
  response: z.output<typeof userSearchConfig.offsetOutput> = PAGE,
  syncToUrl = false,
  width = 1280,
) {
  await page.viewport(1800, 1000);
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
  const users = createRoute({
    getParentRoute: () => app,
    path: "system/users",
    validateSearch: Route.options.validateSearch,
    component: PageView,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([users])]),
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <div style={{ width }}>
          <RouterProvider router={router} />
        </div>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return {
    container: screen.container,
    i18n,
    router,
    screen,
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
// Active, deleted and protected rows: the read-only log entry ignores the write target rules.
export const LOG_ROWS: z.output<typeof userSearchConfig.offsetOutput> = {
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
      version: 0,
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
      version: 0,
    },
  ],
  pagination: { ...PAGE.pagination, total: 3 },
};

const EMPTY_HISTORY: z.output<typeof auditLogSearchConfig.cursorOutput> = {
  items: [],
  pagination: {
    pageSize: 50,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    endCursor: null,
  },
};

// The real Users page in the application's dialog provider. A user's history reads as empty;
// `historyReads` collects the IDs it was read for.
export async function renderUsersPage(permissions: readonly Permission[]) {
  const historyReads: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).endsWith("/auditLog/list")) {
      historyReads.push(
        JSON.parse(typeof init?.body === "string" ? init.body : "null").json.targetId,
      );
      return Response.json({ json: EMPTY_HISTORY });
    }
    return Response.json({ json: LOG_ROWS });
  });
  await page.viewport(1800, 1000);
  const i18n = createI18n();
  await i18n.loadNamespaces(["user", "role", "audit-log"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const UsersPage = Route.options.component;
  if (!UsersPage) {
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
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const users = createRoute({
    getParentRoute: () => app,
    path: "system/users",
    validateSearch: Route.options.validateSearch,
    component: UsersPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([users])]),
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.element(page.getByText("Protected Person", { exact: true })).toBeVisible();
  return { screen, container: screen.container, router, historyReads };
}
