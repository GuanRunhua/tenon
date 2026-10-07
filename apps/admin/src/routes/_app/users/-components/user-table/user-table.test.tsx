// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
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
import type { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import { userListDefinition } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";

import { UserTable } from "./user-table.tsx";

const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
const PAGE: z.output<typeof userListDefinition.output> = {
  items: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000002",
      name: "A Person",
      email: "person@example.test",
      status: "active",
      isSuperAdmin: false,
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
  vi.unstubAllGlobals();
});
// Real account/ability context and native query state verify the module's public composite wiring.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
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
  function PageView() {
    const table = useTableSearch(userListDefinition, { syncToUrl: false });
    const query = useQuery({
      queryKey: ["user-table-fixture"],
      queryFn: async () => PAGE,
      initialData: PAGE,
      staleTime: Infinity,
    });
    return <UserTable table={table} query={query} onAction={() => {}} />;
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
  const page = createRoute({ getParentRoute: () => app, path: "users", component: PageView });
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
  return container;
}
it("declares the approved fixed widths and ordinary default end-pinned actions", async () => {
  const container = await mount();
  const table = container.querySelector("table");
  expect(
    [0, 1, 2, 3, 4].map((index) => table?.style.getPropertyValue(`--col-${index}-size`)),
  ).toStrictEqual(["280px", "280px", "208px", "192px", "64px"]);
  expect(table?.style.getPropertyValue("--table-size")).toBe("1024px");
  expect(container.querySelector("tbody td:last-child")?.getAttribute("style")).toContain("sticky");
  expect(container.querySelector('[role="separator"][aria-label="Resize Actions"]')).toBeNull();
});
it("uses account-scoped Users storage and keeps name/actions unhideable", async () => {
  const container = await mount();
  await act(async () =>
    container.querySelector<HTMLButtonElement>('button[aria-label="Columns"]')?.click(),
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
  expect(localStorage.getItem(`tenon.table:${OWNER}:users`)).toContain('"hidden":["email"]');
});
