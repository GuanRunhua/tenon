import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { expect, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

// The shared harness of the split sign-in page tests: the generated sign-in route on a stubbed
// transport, its locators and the browser state each test restores.

export const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const ROOT_ATTRIBUTES = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
let router: ReturnType<typeof getRouter> | undefined;

// The root route's shell renders the whole document; without it the app renders inside the test
// page, as the router then wraps the root in a fragment.
Reflect.deleteProperty(routeTree.options, "shellComponent");

// Run before each test. After sign-in the app opens with a compact side menu whose marker slides
// between items, as on a tablet-width screen that allows motion.
export async function setUpSignIn() {
  await page.viewport(900, 800);
  await setReducedMotion("no-preference");
}

// Run after each test.
export async function resetSignIn() {
  await setReducedMotion("reduce");
  vi.unstubAllGlobals();
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  router = undefined;
  localStorage.clear();
  sessionStorage.clear();
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of ROOT_ATTRIBUTES) {
    document.documentElement.setAttribute(name, value);
  }
}

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}

export function getPath(url: RequestInfo | URL) {
  return url instanceof Request
    ? new URL(url.url).pathname
    : String(url).replace(/^https?:\/\/[^/]+/, "");
}

export const email = page.getByRole("textbox", { name: "Email" });
export const code = page.getByRole("textbox", { name: /^(6-digit code|Backup code)/ });
// A string given to getByText matches an element's whole text, so a message part is found by a
// pattern, as the old page-text checks did.
export function textContaining(text: string) {
  return page.getByText(new RegExp(text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}

// The generated sign-in route, with a second factor for these methods, reading the API from a
// stubbed transport.
export async function renderSignIn(
  methods: string[],
  handler: (path: string, options?: RequestInit) => Response | Promise<Response>,
) {
  let isSignedIn = false;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = getPath(url);
    if (path === "/api/rpc/account/me") {
      return isSignedIn
        ? Response.json({ json: ACCOUNT })
        : Response.json(
            {
              json: {
                defined: true,
                code: "UNAUTHORIZED",
                message: "Authentication required.",
                data: { tenon: { ...TENON_ERRORS.UNAUTHORIZED } },
              },
            },
            { status: 401 },
          );
    }
    if (path === "/api/rpc/account/getSignInOptions") {
      return Response.json({ json: { canResetPassword: false, canUseEmailCode: true } });
    }
    if (path === "/api/auth/sign-in/email") {
      return Response.json({ twoFactorRedirect: true, twoFactorMethods: methods });
    }
    const response = await handler(path, options);
    if (path.includes("/verify-") && response.ok) {
      isSignedIn = true;
    }
    return response;
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    context: instance.options.context,
    history: createMemoryHistory({ initialEntries: ["/sign-in"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  await instance.load();
  await render(
    <StrictMode>
      <RouterProvider router={instance} />
    </StrictMode>,
  );
  await expect.element(email).toBeVisible();
  return { router: instance, fetch };
}

// The mounted router's mutation states, for checking that no credential or token was cached.
export function mutationState() {
  return JSON.stringify(
    router?.options.context.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
}
