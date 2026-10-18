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
import { act, useReducer } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { Can } from "#/components/layout/can/can.tsx";
import { useCurrentAccount } from "#/hooks/use-current-account.ts";
import {
  getCachedAccount,
  leaveSession,
  loadCurrentAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { TABS_STORAGE_KEY } from "#/lib/constants/tabs.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import { requirePermission } from "#/routes/_app/-utils/require-permission.util.ts";
import { defineAbilityFor, PERMISSION } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { usePermissionSync } from "./use-permission-sync.ts";

// jsdom has no document navigation; a session end is observed as a requested page load.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Target",
  email: "target@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [PERMISSION.USER.READ],
  locale: "en",
  preferences: preferencesSchema.parse({}),
};
// The layout renders the real Users rename hook, as a Users page beneath it would.
const captureUserUpdate = vi.fn<(hook: ReturnType<typeof useUpdateUser>) => void>();
// The layout can render again, for any reason, before a requested page load replaces it.
const captureLayoutRender = vi.fn<(render: () => void) => void>();
let root: ReturnType<typeof createRoot> | undefined;
let visibility: DocumentVisibilityState = "visible";
const caches: ReturnType<typeof createQueryClient>[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  visibility = "visible";
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  startPageLoad.mockReset();
  captureUserUpdate.mockReset();
  captureLayoutRender.mockReset();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

// Query's focus manager listens for the browser's bubbling visibilitychange on window.
function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}

// Leaving and returning to the page is what makes Query reread the account.
function returnToPage() {
  setVisibility("hidden");
  setVisibility("visible");
}

// Mount real Query, Router guards, navigation and Can around the production synchronization hook.
async function mount(path = "/") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  setCachedAccount(cache, ACCOUNT);
  const i18n = createI18n();
  const base = createRootRouteWithContext<{ queryClient: typeof cache; i18n: typeof i18n }>()({
    component: Outlet,
  });
  // Like the app header, a child of the layout reads the account name and offers the Users rename.
  function Header() {
    const { account } = useCurrentAccount();
    captureUserUpdate(useUpdateUser());
    return <output aria-label="Account name">{account?.name}</output>;
  }
  function Layout() {
    usePermissionSync();
    const [, render] = useReducer((count: number) => count + 1, 0);
    captureLayoutRender(render);
    const router = useRouter();
    const { ability } = useRouteContext({ from: "/_app" });
    const sections = buildNavigation(Object.values(router.routesById), ability);
    return (
      <>
        <Header />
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
  await act(async () => returnToPage());
  await vi.waitFor(async () =>
    act(async () => expect(fixture.container.textContent).toContain("Create user")),
  );
  expect(getCachedAccount(fixture.cache)).toStrictEqual(granted);
  expect(fixture.container.querySelector("input")).toBe(draft);
  expect(draft?.value).toBe("Unsent draft");
  fetch.mockResolvedValueOnce(Response.json({ json: { ...ACCOUNT, permissions: [] } }));
  await act(async () => returnToPage());
  await vi.waitFor(async () =>
    act(async () => {
      expect(fixture.container.textContent).not.toContain("Create user");
      expect(fixture.container.querySelector("nav")?.textContent).not.toContain("/users");
    }),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fixture.router.state.location.href).toBe("/");
  expect(startPageLoad).not.toHaveBeenCalled();
});

it("reads every 60 seconds while visible, not on first mount, and on return after hidden time", async () => {
  vi.useFakeTimers();
  await mount();
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ json: ACCOUNT }));
  await act(async () => vi.advanceTimersByTimeAsync(59_999));
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(fetch).toHaveBeenCalledOnce();
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(fetch).toHaveBeenCalledTimes(2);
  await act(async () => setVisibility("hidden"));
  await act(async () => vi.advanceTimersByTimeAsync(180_000));
  expect(fetch).toHaveBeenCalledTimes(2);
  await act(async () => setVisibility("visible"));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(startPageLoad).not.toHaveBeenCalled();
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

it("shares one read across repeated returns and stops reading after unmount", async () => {
  vi.useFakeTimers();
  await mount();
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  await act(async () => {
    returnToPage();
    returnToPage();
  });
  await act(async () => vi.advanceTimersByTimeAsync(20));
  expect(fetch).toHaveBeenCalledOnce();
  await act(async () => response.resolve(Response.json({ json: ACCOUNT })));
  await act(async () => vi.advanceTimersByTimeAsync(20));
  await act(async () => root?.unmount());
  root = undefined;
  await act(async () => {
    returnToPage();
    await vi.advanceTimersByTimeAsync(180_000);
  });
  expect(fetch).toHaveBeenCalledOnce();
});

it("unchanged polls retain drafts and skip route invalidation", async () => {
  const fixture = await mount();
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  const draft = fixture.container.querySelector("input");
  const snapshot = getCachedAccount(fixture.cache);
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  await act(async () => returnToPage());
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(fixture.cache.isFetching()).toBe(0));
  expect(invalidate).not.toHaveBeenCalled();
  expect(getCachedAccount(fixture.cache)).toBe(snapshot);
  expect(fixture.container.querySelector("input")).toBe(draft);
  expect(draft?.value).toBe("Unsent draft");
});

it("loads the current address afresh when a read returns another account signed in on the shared cookie", async () => {
  const fixture = await mount("/users");
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  sessionStorage.setItem(TABS_STORAGE_KEY, "[]");
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: { ...ACCOUNT, id: "019a17e4-3c4b-7000-8000-000000000002", name: "Other" },
    }),
  );
  await act(async () => returnToPage());
  await vi.waitFor(() => expect(startPageLoad).toHaveBeenCalled());
  expect(startPageLoad.mock.calls).toStrictEqual([["/users"]]);
  expect(getCachedAccount(fixture.cache)).toBeUndefined();
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).toBeNull();
  expect(invalidate).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledOnce();
});

it("sends no account read when the layout renders again after the session ended", async () => {
  const fixture = await mount();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  await act(async () => leaveSession(fixture.cache, "/sign-in"));
  const render = captureLayoutRender.mock.lastCall?.[0];
  if (!render) {
    throw new Error("Expected the layout to render");
  }
  await act(async () => render());
  await act(async () => returnToPage());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetch).not.toHaveBeenCalled();
  expect(getCachedAccount(fixture.cache)).toBeUndefined();
  expect(startPageLoad.mock.calls).toStrictEqual([["/sign-in"]]);
});

it("shows a Users self-rename in the header name without rerunning route guards", async () => {
  const fixture = await mount();
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  const draft = fixture.container.querySelector("input");
  const renamed = { ...ACCOUNT, name: "Renamed from Users" };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url) =>
      Response.json({ json: url === "/api/rpc/account/me" ? renamed : { userId: ACCOUNT.id } }),
    );
  const updateUser = captureUserUpdate.mock.lastCall?.[0];
  if (!updateUser) {
    throw new Error("Expected the Users rename hook");
  }
  await act(async () => {
    await updateUser.mutateAsync({ userId: ACCOUNT.id, name: renamed.name });
  });
  await vi.waitFor(async () =>
    act(async () =>
      expect(fixture.container.querySelector("output")?.textContent).toBe("Renamed from Users"),
    ),
  );
  expect(fetch.mock.calls.map(([url]) => url)).toStrictEqual([
    "/api/rpc/user/update",
    "/api/rpc/account/me",
  ]);
  expect(invalidate).not.toHaveBeenCalled();
  expect(fixture.container.querySelector("input")).toBe(draft);
});
