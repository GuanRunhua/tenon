// @vitest-environment jsdom
import { RiUserLine } from "@remixicon/react";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { Can } from "#/components/layout/can/can.tsx";
import {
  getCachedAccount,
  loadCurrentAccount,
  removeCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { defineAbilityFor, PERMISSION } from "@tenon/contracts/permissions";
import { appearanceSchema } from "@tenon/contracts/schemas";

import { usePermissionSync } from "./use-permission-sync.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Target",
  email: "target@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [PERMISSION.USER.READ],
  locale: "en",
  appearance: appearanceSchema.parse({}),
};
let root: ReturnType<typeof createRoot> | undefined;
const caches: ReturnType<typeof createQueryClient>[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

// Mount real Query, Router guards, navigation and Can around the production synchronization hook.
async function mount(path = "/") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  setCachedAccount(cache, ACCOUNT);
  const i18n = createI18n();
  const base = createRootRouteWithContext<{ queryClient: typeof cache; i18n: typeof i18n }>()({
    component: Outlet,
  });
  function Layout() {
    usePermissionSync();
    const router = useRouter();
    const { ability } = useRouteContext({ from: "/_app" });
    const sections = buildNavigation(Object.values(router.routesById), ability);
    return (
      <>
        <nav>
          {sections
            .flatMap((section) => section.items)
            .map((item) => (
              <span key={item.id}>{item.to}</span>
            ))}
        </nav>
        <Can authorization={PERMISSION.USER.CREATE}>
          <button type="button">Create user</button>
        </Can>
        <Outlet />
      </>
    );
  }
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: async () => {
      const me = await loadCurrentAccount(cache);
      if (!me) {
        throw new Error("Expected signed-in fixture account");
      }
      return { me, ability: defineAbilityFor(me.permissions) };
    },
    component: Layout,
  });
  function Page() {
    return <input aria-label="Draft" defaultValue="Unsent draft" />;
  }
  const home = createRoute({ getParentRoute: () => app, path: "/", component: Page });
  const users = createRoute({
    getParentRoute: () => app,
    path: "users",
    beforeLoad: ({ context }) => requirePermission(context, PERMISSION.USER.READ),
    staticData: {
      title: "navigation.users",
      nav: { group: "system", icon: RiUserLine, order: 0, permission: PERMISSION.USER.READ },
    },
    component: Page,
    errorComponent: () => <p>Denied</p>,
  });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([home, users])]),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: cache, i18n },
    isServer: false,
    origin: "http://localhost",
    scrollRestoration: false,
    defaultPendingMs: Infinity,
    Wrap: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(<RouterProvider router={router} />));
  return { cache, router, container };
}

it("updates a target's menus and buttons after another administrator grants or revokes access, without reloading", async () => {
  const fixture = await mount();
  const draft = fixture.container.querySelector("input");
  expect(fixture.container.textContent).toContain("/users");
  expect(fixture.container.textContent).not.toContain("Create user");
  const granted = { ...ACCOUNT, permissions: [PERMISSION.USER.READ, PERMISSION.USER.CREATE] };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: granted }));
  await act(async () => window.dispatchEvent(new Event("focus")));
  await vi.waitFor(async () =>
    act(async () => expect(fixture.container.textContent).toContain("Create user")),
  );
  expect(getCachedAccount(fixture.cache)).toStrictEqual(granted);
  expect(fixture.container.querySelector("input")).toBe(draft);
  expect(draft?.value).toBe("Unsent draft");
  fetch.mockResolvedValueOnce(Response.json({ json: { ...ACCOUNT, permissions: [] } }));
  await act(async () => window.dispatchEvent(new Event("focus")));
  await vi.waitFor(async () =>
    act(async () => {
      expect(fixture.container.textContent).not.toContain("Create user");
      expect(fixture.container.querySelector("nav")?.textContent).not.toContain("/users");
    }),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fixture.router.state.location.href).toBe("/");
});

it("reapplies the current route guard when a foreground poll observes a revoked read grant", async () => {
  vi.useFakeTimers();
  const fixture = await mount("/users");
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { ...ACCOUNT, permissions: [] } }));
  await act(async () => vi.advanceTimersByTimeAsync(59_999));
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fixture.container.textContent).toContain("Denied");
  expect(fixture.router.state.location.pathname).toBe("/users");
  expect(fixture.container.querySelector("input")).toBeNull();
});

it("suspends hidden polling, deduplicates return/focus and cleans up on logout and unmount", async () => {
  let visibility: DocumentVisibilityState = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.useFakeTimers();
  const fixture = await mount();
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  visibility = "hidden";
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await act(async () => vi.advanceTimersByTimeAsync(180_000));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(fetch).not.toHaveBeenCalled();
  visibility = "visible";
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  expect(fetch).toHaveBeenCalledOnce();
  await act(async () => response.resolve(Response.json({ json: ACCOUNT })));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  await act(async () => removeCachedAccount(fixture.cache));
  await act(async () => vi.advanceTimersByTimeAsync(180_000));
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(fetch).toHaveBeenCalledOnce();
  await act(async () => root?.unmount());
  root = undefined;
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(180_000);
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it("unchanged polls retain drafts and skip route invalidation", async () => {
  const fixture = await mount();
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  const draft = fixture.container.querySelector("input");
  const identity = getCachedAccount(fixture.cache);
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  await act(async () => window.dispatchEvent(new Event("focus")));
  await vi.waitFor(() => expect(fixture.cache.isFetching()).toBe(0));
  expect(fetch).toHaveBeenCalledOnce();
  expect(invalidate).not.toHaveBeenCalled();
  expect(getCachedAccount(fixture.cache)).toBe(identity);
  expect(fixture.container.querySelector("input")).toBe(draft);
  expect(draft?.value).toBe("Unsent draft");
});
