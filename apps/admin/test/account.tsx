import { createBrowserHistory, createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useEffect, useLayoutEffect } from "react";
import { expect, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { cleanup, render } from "vitest-browser-react";

import { usePageGuardScope } from "#/hooks/use-page-guard.ts";
import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { PageGuardScope } from "#/lib/factories/page-guard-scope.factory.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { Route } from "#/routes/_app/account/index.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

// Session-end loads are observed without navigating away from Vitest.

const originalHref = window.location.href;
const rootAttributes = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
// The app shell owns a document in production; the Browser Mode page already supplies it.
Reflect.deleteProperty(routeTree.options, "shellComponent");

export const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Before",
  email: "profile@example.test",
  lastSignInAt: "2026-10-14T00:00:00Z",
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

export const cleanups: (() => void)[] = [];
const routers: ReturnType<typeof getRouter>[] = [];

export let tabs: ReturnType<typeof usePageTabsStore> | undefined;
export let guard: PageGuardScope | undefined;
// A tab Refresh remounts the page; count the account page's mounts.
export let pageMounts = 0;
export async function resetAccount() {
  await cleanup();
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", originalHref);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  for (const attribute of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(attribute);
  }
  for (const attribute of rootAttributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
  tabs = undefined;
  guard = undefined;
  pageMounts = 0;
  vi.mocked(startPageLoad).mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

export const CURRENT_DEVICE = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
  userAgent: "Mozilla/5.0 (Macintosh) Chrome/130 Safari/537",
  ipAddress: "127.0.0.1",
  createdAt: "2026-10-12T00:00:00Z",
  lastActiveAt: "2026-10-14T00:00:00Z",
  isCurrent: true,
};
export const OTHER_DEVICE = {
  ...CURRENT_DEVICE,
  id: "019a17e4-3c4b-7000-8000-000000000021",
  isCurrent: false,
};
export async function renderAccount(
  width = 900,
  href = "/account?section=profile",
  items: (typeof CURRENT_DEVICE)[] = [],
  useBrowserHistory = false,
  activity?: (options?: RequestInit) => Promise<Response>,
) {
  await page.viewport(width === 900 ? 1280 : width, 896);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  const Component = Route.options.component;
  if (!Component) {
    throw new Error("Expected account route component");
  }
  const CapturePage = () => {
    const store = usePageTabsStore();
    const scope = usePageGuardScope();
    useEffect(() => {
      tabs = store;
      guard = scope;
    }, [store, scope]);
    useLayoutEffect(() => {
      pageMounts++;
    }, []);
    return <Component />;
  };
  Route.update({ component: CapturePage });
  cleanups.push(() => Route.update({ component: Component }));
  const router = getRouter();
  router.history.destroy();
  routers.push(router);
  const history = useBrowserHistory
    ? createBrowserHistory()
    : createMemoryHistory({ initialEntries: ["/", href] });
  if (useBrowserHistory) {
    history.replace("/");
    history.flush();
    history.push(href);
    history.flush();
    cleanups.push(() => history.destroy());
  }
  router.update({
    context: router.options.context,
    history,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(router.options.context.queryClient, ACCOUNT);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (getRequestPath(url) === "/api/rpc/account/updateProfile") {
      return Response.json({ json: { ...ACCOUNT, name: "Confirmed" } });
    }
    if (getRequestPath(url) === "/api/rpc/account/me") {
      return Response.json({ json: { ...ACCOUNT, name: "Confirmed" } });
    }
    if (getRequestPath(url) === "/api/rpc/account/listSecurityActivity") {
      return activity
        ? activity(options)
        : Response.json({
            json: {
              items: [],
              pagination: {
                pageSize: 20,
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: null,
                endCursor: null,
              },
            },
          });
    }
    if (getRequestPath(url) === "/api/rpc/account/listSessions") {
      return Response.json({ json: { items } });
    }
    if (getRequestPath(url) === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({
        json: { twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 },
      });
    }
    if (getRequestPath(url) === "/api/rpc/account/getSignInOptions") {
      return Response.json({ json: { canResetPassword: false, canUseEmailCode: true } });
    }
    if (getRequestPath(url) === "/api/rpc/account/listPasskeys") {
      return Response.json({ json: { items: [] } });
    }
    throw new Error("Unexpected request");
  });
  await router.load();
  await render(<RouterProvider router={router} />);
  await expect.element(page.getByRole("heading", { name: "My account", level: 1 })).toBeVisible();
  return router;
}

// The account tab in the strip; its identity comes from the committed Router match, which retains
// the index route's trailing slash.
export function getAccountTabPath() {
  const path = document.querySelector('[data-page-tab^="/account"]')?.getAttribute("data-page-tab");
  if (!path) {
    throw new Error("Expected the actual account tab in the strip");
  }
  return path;
}

export function getRequestPath(url: RequestInfo | URL) {
  return new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
}

// Native Auth sends JSON text; assert the transport representation before inspecting it.
export function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}

// Narrow native inputs once at the DOM boundary for value, form and validity assertions.
export function getInput(label: string) {
  const input =
    label === "Name"
      ? page.getByRole("textbox", { name: label, exact: true }).element()
      : page.getByLabelText(label, { exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`Expected ${label} input`);
  }
  return input;
}

export const FACTOR_URI =
  "otpauth://totp/Tenon:profile@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Tenon";
export const FACTOR_CODES = Array.from({ length: 10 }, (_, index) => `Code${index}-Mixed`);

// Exercise the real native client while existing mounted Router/account fixtures retain their owners.
export function mockFactorRequests(
  handler: (path: string, options?: RequestInit) => Response | Promise<Response>,
  status: () => {
    twoFactorEnabled: boolean;
    hasAuthenticator: boolean;
    backupCodesRemaining: number;
  },
) {
  const previous = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    const path = getRequestPath(url);
    if (path.startsWith("/api/auth/two-factor/")) {
      return handler(path, options);
    }
    if (path === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({ json: status() });
    }
    if (previous) {
      return previous(url, options);
    }
    throw new Error("Expected existing account transport");
  });
}
