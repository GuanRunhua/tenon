import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { AccountPasskeys } from "#/routes/_app/account/-components/account-passkeys/account-passkeys.tsx";

export const SAFARI = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  name: "Safari · iOS",
  createdAt: "2026-10-08T07:05:00Z",
};
export const CHROME = {
  id: "019a17e4-3c4b-7000-8000-000000000032",
  name: "Chrome · macOS",
  createdAt: "2026-10-03T22:42:00Z",
};
export const SAVED_ID = "019a17e4-3c4b-7000-8000-000000000033";
const CHROME_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
export const REGISTRATION_OPTIONS = {
  challenge: "Y2hhbGxlbmdl",
  rp: { name: "Tenon", id: "localhost" },
  user: { id: "dXNlcg", name: "profile@example.test", displayName: "Profile" },
  pubKeyCredParams: [{ alg: -7, type: "public-key" }],
  excludeCredentials: [],
  authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
};

const originalUserAgent = navigator.userAgent;
let authenticatorId: string;
let screen: Awaited<ReturnType<typeof render>> | undefined;
export async function setupPasskeys() {
  await page.viewport(900, 800);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "no-preference" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  await cdp().send("WebAuthn.enable");
  const authenticator = await cdp().send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  authenticatorId = authenticator.authenticatorId;
  await cdp().send("Emulation.setUserAgentOverride", { userAgent: CHROME_USER_AGENT });
}
export async function resetPasskeys() {
  await screen?.unmount();
  screen = undefined;
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
  vi.restoreAllMocks();
  await cdp().send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await cdp().send("Emulation.setUserAgentOverride", { userAgent: originalUserAgent });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  vi.unstubAllGlobals();
}

type Request = { path: string; query: URLSearchParams; body: unknown };
type Handler = (request: Request) => Response | Promise<Response> | undefined;

// The real oRPC and Better Auth clients run against fetch; each test answers only what it changes.
export async function renderPasskeys({
  items = [SAFARI, CHROME],
  twoFactorEnabled = false,
  language = "en",
  handle = () => undefined,
}: { items?: unknown[]; twoFactorEnabled?: boolean; language?: string; handle?: Handler } = {}) {
  await page.viewport(900, 800);
  const requests: Request[] = [];
  vi.spyOn(window, "fetch").mockImplementation(async (url, options) => {
    const target = new URL(url instanceof Request ? url.url : String(url), "http://localhost");
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    const request = { path: target.pathname, query: target.searchParams, body };
    requests.push(request);
    const response = await handle(request);
    if (response) {
      return response;
    }
    if (request.path === "/api/rpc/account/listPasskeys") {
      return Response.json({ json: { items } });
    }
    if (request.path === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({
        json: { twoFactorEnabled, hasAuthenticator: twoFactorEnabled, backupCodesRemaining: 0 },
      });
    }
    throw new Error(`Unexpected request ${request.path}`);
  });
  const queryClient = createQueryClient({ onAuthError() {} });
  const i18n = createI18n();
  await i18n.loadNamespaces(["account"]);
  await i18n.changeLanguage(language);
  // The section's openers need the signed-in layout's dialog provider, which reads the router.
  const rootRoute = createRootRoute();
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/account",
        component: () => (
          <DialogProvider>
            <AccountPasskeys />
          </DialogProvider>
        ),
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/account"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
  return { requests, queryClient, screen };
}

// Keep the native method so a pending-ceremony spy can later resolve with a genuine credential.
const nativeCreate = navigator.credentials.create.bind(navigator.credentials);
export function createCredential() {
  return nativeCreate({
    publicKey: {
      challenge: new Uint8Array([1, 2, 3]),
      rp: { name: "Tenon", id: "localhost" },
      user: { id: new Uint8Array([1]), name: "profile@example.test", displayName: "Profile" },
      pubKeyCredParams: [{ alg: -7, type: "public-key" }],
      authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
    },
  });
}
// Registration answers every native step with success unless a test overrides one.
export function registration(overrides: Partial<Record<string, () => Response>> = {}): Handler {
  return ({ path, body }) => {
    const override = overrides[path];
    if (override) {
      return override();
    }
    if (path === "/api/auth/tenon/passkey/confirm-password") {
      return Response.json({ expiresAt: "2026-10-15T10:05:00Z" });
    }
    if (path === "/api/auth/passkey/generate-register-options") {
      return Response.json(REGISTRATION_OPTIONS);
    }
    if (path === "/api/auth/passkey/verify-registration") {
      const name = typeof body === "object" && body !== null && "name" in body ? body.name : null;
      return Response.json({ id: SAVED_ID, name, credentialID: "AQ", publicKey: "public" });
    }
    if (path === "/api/rpc/account/renamePasskey") {
      return Response.json({ json: { passkeyId: SAVED_ID } });
    }
    return undefined;
  };
}

export function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}
export function dialog() {
  return page.getByRole("dialog").element();
}
export function dialogTitle() {
  return page.getByRole("dialog").getByRole("heading").element().textContent;
}
export function footerLabels() {
  // Only the footer slot distinguishes these actions from the corner close button.
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  if (!footer) {
    throw new Error("Expected dialog footer");
  }
  return page
    .elementLocator(footer)
    .getByRole("button")
    .elements()
    .map((control) => control.textContent);
}
