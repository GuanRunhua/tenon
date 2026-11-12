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
import { useReducer } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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

// A real page load would replace the test page; a session end is observed as a requested load.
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
const RENAMED = { ...ACCOUNT, name: "Renamed from Users" };
let visibility: DocumentVisibilityState = "visible";
const caches: ReturnType<typeof createQueryClient>[] = [];

afterEach(() => {
  visibility = "visible";
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  startPageLoad.mockReset();
  sessionStorage.clear();
  vi.useRealTimers();
});

// Headless Chromium keeps the test page visible, so the page's visibility is set through its
// getter and the browser's event is sent; Query's focus manager listens for it on window.
function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}

// Leaving and returning to the page is what makes Query reread the account.
function returnToPage() {
  setVisibility("hidden");
  setVisibility("visible");
}

function pathOf(input: RequestInfo | URL) {
  return new URL(input instanceof Request ? input.url : String(input), location.origin).pathname;
}

const draft = page.getByRole("textbox", { name: "Draft" });
const createUser = page.getByRole("button", { name: "Create user" });
const navigation = page.getByRole("navigation");

// Mount real Query, Router guards, navigation and Can around the production synchronization hook.
async function renderLayout(path = "/") {
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  setCachedAccount(cache, ACCOUNT);
  const i18n = createI18n();
  const base = createRootRouteWithContext<{ queryClient: typeof cache; i18n: typeof i18n }>()({
    component: Outlet,
  });
  // Like the app header, a child of the layout reads the account name and offers the Users rename,
  // through the real Users rename hook a Users page beneath it would use.
  function Header() {
    const { account } = useCurrentAccount();
    const updateUser = useUpdateUser();
    return (
      <>
        <output aria-label="Account name">{account?.name}</output>
        <button
          type="button"
          onClick={() =>
            void updateUser.mutateAsync(
              { userId: ACCOUNT.id, name: RENAMED.name, version: 0 },
              crypto.randomUUID(),
            )
          }
        >
          Rename me
        </button>
      </>
    );
  }
  function Layout() {
    usePermissionSync();
    // The layout can render again, for any reason, before a requested page load replaces it.
    const [, renderAgain] = useReducer((count: number) => count + 1, 0);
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
        <button type="button" onClick={renderAgain}>
          Render layout
        </button>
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
    path: "system/users",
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
  const screen = await render(<RouterProvider router={router} />);
  return { cache, router, unmount: screen.unmount };
}

it("updates a target's menus and buttons after another administrator grants or revokes access, without reloading", async () => {
  const fixture = await renderLayout();
  const draftElement = draft.element();
  await expect.element(navigation).toMatchTextContent("/system/users");
  await expect.element(createUser).not.toBeInTheDocument();
  const granted = { ...ACCOUNT, permissions: [PERMISSION.USER.READ, PERMISSION.USER.CREATE] };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ json: granted }));
  returnToPage();
  await expect.element(createUser).toBeVisible();
  expect(getCachedAccount(fixture.cache)).toStrictEqual(granted);
  expect(draft.element()).toBe(draftElement);
  await expect.element(draft).toHaveValue("Unsent draft");
  fetch.mockResolvedValueOnce(Response.json({ json: { ...ACCOUNT, permissions: [] } }));
  returnToPage();
  await expect.element(createUser).not.toBeInTheDocument();
  await expect.element(navigation).not.toMatchTextContent("/system/users");
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fixture.router.state.location.href).toBe("/");
  expect(startPageLoad).not.toHaveBeenCalled();
});

// Chromium reads a reply's body in a task of its own, outside the controlled clock, so each read
// is waited for before the clock moves on.
it("reads every 60 seconds while visible, not on first mount, and on return after hidden time", async () => {
  vi.useFakeTimers();
  const fixture = await renderLayout();
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ json: ACCOUNT }));
  await vi.advanceTimersByTimeAsync(59_999);
  expect(fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledOnce();
  await expect.poll(() => fixture.cache.isFetching()).toBe(0);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect.poll(() => fixture.cache.isFetching()).toBe(0);
  setVisibility("hidden");
  await vi.advanceTimersByTimeAsync(180_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  setVisibility("visible");
  await vi.advanceTimersByTimeAsync(20);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(startPageLoad).not.toHaveBeenCalled();
});

it("reapplies the current route guard when a foreground poll observes a revoked read grant", async () => {
  vi.useFakeTimers();
  const fixture = await renderLayout("/system/users");
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { ...ACCOUNT, permissions: [] } }));
  await vi.advanceTimersByTimeAsync(59_999);
  expect(fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledOnce();
  await expect.poll(() => fixture.cache.isFetching()).toBe(0);
  // The Router reruns its guards on its own timers.
  await vi.advanceTimersByTimeAsync(20);
  await expect.element(page.getByText("Denied")).toBeVisible();
  expect(fixture.router.state.location.pathname).toBe("/system/users");
  await expect.element(draft).not.toBeInTheDocument();
});

it("shares one read across repeated returns and stops reading after unmount", async () => {
  vi.useFakeTimers();
  const fixture = await renderLayout();
  const response = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
  returnToPage();
  returnToPage();
  await vi.advanceTimersByTimeAsync(20);
  expect(fetch).toHaveBeenCalledOnce();
  response.resolve(Response.json({ json: ACCOUNT }));
  await expect.poll(() => fixture.cache.isFetching()).toBe(0);
  await fixture.unmount();
  returnToPage();
  await vi.advanceTimersByTimeAsync(180_000);
  expect(fetch).toHaveBeenCalledOnce();
});

it("unchanged polls retain drafts and skip route invalidation", async () => {
  const fixture = await renderLayout();
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  const draftElement = draft.element();
  const snapshot = getCachedAccount(fixture.cache);
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  returnToPage();
  await expect.poll(() => fetch).toHaveBeenCalledOnce();
  await expect.poll(() => fixture.cache.isFetching()).toBe(0);
  expect(invalidate).not.toHaveBeenCalled();
  expect(getCachedAccount(fixture.cache)).toBe(snapshot);
  expect(draft.element()).toBe(draftElement);
  await expect.element(draft).toHaveValue("Unsent draft");
});

it("loads the current address afresh when a read returns another account signed in on the shared cookie", async () => {
  const fixture = await renderLayout("/system/users");
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  sessionStorage.setItem(TABS_STORAGE_KEY, "[]");
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      json: { ...ACCOUNT, id: "019a17e4-3c4b-7000-8000-000000000002", name: "Other" },
    }),
  );
  returnToPage();
  await expect.poll(() => startPageLoad).toHaveBeenCalled();
  expect(startPageLoad.mock.calls).toStrictEqual([["/system/users"]]);
  expect(getCachedAccount(fixture.cache)).toBeUndefined();
  expect(sessionStorage.getItem(TABS_STORAGE_KEY)).toBeNull();
  expect(invalidate).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledOnce();
});

it("sends no account read when the layout renders again after the session ended", async () => {
  const fixture = await renderLayout();
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  leaveSession(fixture.cache, "/sign-in");
  await userEvent.click(page.getByRole("button", { name: "Render layout" }));
  // A controlled clock past one poll interval: neither the return nor the poll reads.
  vi.useFakeTimers();
  returnToPage();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).not.toHaveBeenCalled();
  expect(getCachedAccount(fixture.cache)).toBeUndefined();
  expect(startPageLoad.mock.calls).toStrictEqual([["/sign-in"]]);
});

it("shows a Users self-rename in the header name without rerunning route guards", async () => {
  const fixture = await renderLayout();
  const invalidate = vi.spyOn(fixture.router, "invalidate");
  const draftElement = draft.element();
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    Response.json({
      json: pathOf(input) === "/api/rpc/account/me" ? RENAMED : { userId: ACCOUNT.id },
    }),
  );
  await userEvent.click(page.getByRole("button", { name: "Rename me" }));
  await expect
    .element(page.getByRole("status", { name: "Account name" }))
    .toHaveTextContent("Renamed from Users");
  expect(fetch.mock.calls.map(([input]) => pathOf(input))).toStrictEqual([
    "/api/rpc/user/update",
    "/api/rpc/account/me",
  ]);
  expect(invalidate).not.toHaveBeenCalled();
  expect(draft.element()).toBe(draftElement);
});
