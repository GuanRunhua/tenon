import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useGetPasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { PasskeyAddDialog } from "#/routes/_app/account/-components/passkey-add-dialog/passkey-add-dialog.tsx";

// The shared harness of the split PasskeyAddDialog mouse and touch tests.

export const openAddDialog = createDialogOpener(PasskeyAddDialog);
const CHROME = {
  id: "019a17e4-3c4b-7000-8000-000000000032",
  name: "Chrome · macOS",
  createdAt: "2026-10-03T22:42:00Z",
};
export const SAVED_ID = "019a17e4-3c4b-7000-8000-000000000033";
const CHROME_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const REGISTRATION_OPTIONS = {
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

export async function setupAddDialog() {
  await page.viewport(900, 800);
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
export async function resetAddDialog() {
  await screen?.unmount();
  screen = undefined;
  vi.restoreAllMocks();
  await cdp().send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await cdp().send("Emulation.setUserAgentOverride", { userAgent: originalUserAgent });
  vi.unstubAllGlobals();
}

// The page's own list read, so a registration that outlives the dialog shows up in it.
function SavedPasskeys() {
  const query = useGetPasskeys();
  return (
    <ul aria-label="Saved passkeys">
      {query.data?.items.map((item) => (
        <li key={item.id}>{item.name}</li>
      ))}
    </ul>
  );
}

// Real API hooks and the native credentials API use a virtual authenticator at the HTTP boundary.
export async function renderPage() {
  const i18n = createI18n();
  await i18n.loadNamespaces(["account"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
        <SavedPasskeys />
        <Outlet />
      </DialogProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: "/account", component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/account"] }),
  });
  await router.load();
  const requests: { path: string; body: unknown }[] = [];
  let items: { id: string; name: string; createdAt: string }[] = [CHROME];
  vi.spyOn(window, "fetch").mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : String(url), "http://localhost")
      .pathname;
    const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
    requests.push({ path, body });
    if (path === "/api/rpc/account/listPasskeys") {
      return Response.json({ json: { items } });
    }
    if (path === "/api/auth/tenon/passkey/confirm-password") {
      return Response.json({ expiresAt: "2026-10-15T10:05:00Z" });
    }
    if (path === "/api/auth/passkey/generate-register-options") {
      return Response.json(REGISTRATION_OPTIONS);
    }
    if (path === "/api/auth/passkey/verify-registration") {
      const saved = { id: SAVED_ID, name: body.name, createdAt: CHROME.createdAt };
      items = [...items, saved];
      return Response.json({ ...saved, credentialID: "AQ", publicKey: "public" });
    }
    if (path === "/api/rpc/account/renamePasskey") {
      return Response.json({ json: { passkeyId: SAVED_ID } });
    }
    throw new Error(`Unexpected request ${path}`);
  });
  screen = await render(
    <QueryClientProvider client={createQueryClient({ onAuthError() {} })}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.poll(() => savedNames()).toStrictEqual([CHROME.name]);
  return { requests };
}
export function savedNames() {
  return page
    .getByRole("list", { name: "Saved passkeys", includeHidden: true })
    .getByRole("listitem", { includeHidden: true })
    .elements()
    .map((item) => item.textContent);
}
export function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}
export function dialogTitle() {
  return page.getByRole("dialog").getByRole("heading").element().textContent;
}
