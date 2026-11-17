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
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useGetPasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";

import { PasskeyAddDialog } from "./passkey-add-dialog.tsx";

const openAddDialog = createDialogOpener(PasskeyAddDialog);
const CHROME = {
  id: "019a17e4-3c4b-7000-8000-000000000032",
  name: "Chrome · macOS",
  createdAt: "2026-10-03T22:42:00Z",
};
const SAVED_ID = "019a17e4-3c4b-7000-8000-000000000033";
const DEFAULT_NAME = "Chrome · macOS (2)";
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

beforeEach(async () => {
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
});
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  vi.restoreAllMocks();
  await cdp().send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await cdp().send("Emulation.setUserAgentOverride", { userAgent: originalUserAgent });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  vi.unstubAllGlobals();
});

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
async function renderPage() {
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
// Keep the native method so a pending-ceremony spy can later resolve with a genuine credential.
const nativeCreate = navigator.credentials.create.bind(navigator.credentials);
function createCredential() {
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
function savedNames() {
  return page
    .getByRole("list", { name: "Saved passkeys", includeHidden: true })
    .getByRole("listitem", { includeHidden: true })
    .elements()
    .map((item) => item.textContent);
}
function button(label: string) {
  return page.getByRole("button", { name: label, exact: true }).element();
}
function dialogTitle() {
  return page.getByRole("dialog").getByRole("heading").element().textContent;
}
function footerLabels() {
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
function fieldLayout() {
  const input = page
    .getByRole("dialog")
    .getByLabelText(/^(Current password|Name)$/)
    .element();
  if (!(input instanceof HTMLInputElement) || !input.labels?.[0]) {
    throw new Error("Expected labelled input");
  }
  return input.labels[0].getBoundingClientRect().bottom <= input.getBoundingClientRect().top
    ? "vertical"
    : "horizontal";
}
function requestPaths(requests: { path: string; body: unknown }[], path: string) {
  return requests.filter((request) => request.path === path);
}

it("shows native reload recovery after an unconfirmed password confirmation without starting the prompt", async () => {
  await renderPage();
  const respond = vi.mocked(window.fetch).getMockImplementation();
  if (!respond) {
    throw new Error("Expected the passkey request handler");
  }
  const create = vi.spyOn(navigator.credentials, "create");
  let confirmations = 0;
  vi.mocked(window.fetch).mockImplementation(async (url, options) => {
    const path = new URL(url instanceof Request ? url.url : String(url), "http://localhost")
      .pathname;
    if (path === "/api/auth/tenon/passkey/confirm-password") {
      confirmations++;
      throw new TypeError("Confirmation response was lost");
    }
    return respond(url, options);
  });
  void openAddDialog({});
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => document.querySelector('[data-slot="overlay-form-message"]')?.textContent)
    .toBe(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.Reload page",
    );
  await expect
    .element(page.getByRole("button", { name: "Reload page", exact: true }))
    .toBeVisible();
  await expect
    .poll(() => document.activeElement)
    .toBe(document.querySelector('[data-slot="overlay-form-message"] [data-slot="alert"]'));
  expect(dialogTitle()).toBe("Confirm it's you");
  expect(footerLabels()).toStrictEqual(["Cancel", "Continue"]);
  expect(confirmations).toBe(1);
  expect(create).not.toHaveBeenCalled();
});

it("closes an unchanged default name without a prompt, and asks once the name is edited", async () => {
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  await expect.poll(() => savedNames()).toContain(DEFAULT_NAME);
  await userEvent.click(button("Close"));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "Work laptop");
  await userEvent.click(button("Close"));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("keeps Cancel live during the prompt, so closing asks nothing and a late success still lists", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const create = vi.spyOn(navigator.credentials, "create").mockReturnValueOnce(prompt.promise);
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect
    .element(page.getByRole("heading", { name: "Confirm it's you", exact: true }))
    .toBeVisible();
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(page.getByRole("button", { name: "Continue", exact: true }));
  await expect.poll(() => footerLabels()).toStrictEqual(["Cancel"]);
  await expect.element(page.getByRole("dialog")).toMatchTextContent("Waiting for your browser…");
  await expect
    .element(page.getByLabelText("Current password", { exact: true }))
    .not.toBeInTheDocument();
  await expect.poll(() => document.activeElement?.textContent).toBe("Follow your browser's prompt");
  await expect.element(page.getByRole("button", { name: "Cancel", exact: true })).toBeEnabled();
  // Close while the browser prompt is running, not before it starts.
  await expect.poll(() => create).toHaveBeenCalledOnce();
  await userEvent.click(button("Cancel"));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  prompt.resolve(await createCredential());
  await expect.poll(() => savedNames()).toContain(DEFAULT_NAME);
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("retries a cancelled prompt without the password, then saves a changed name", async () => {
  const create = vi
    .spyOn(navigator.credentials, "create")
    .mockRejectedValueOnce(new DOMException("The operation timed out.", "NotAllowedError"));
  const { requests } = await renderPage();
  void openAddDialog({});
  await expect.poll(() => dialogTitle()).toBe("Confirm it's you");
  expect(fieldLayout()).toBe("vertical");
  await userEvent.fill(
    page.getByLabelText("Current password", { exact: true }),
    "secret-current-password",
  );
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => document.body.textContent)
    .toContain("The browser prompt was cancelled or timed out.");
  expect(footerLabels()).toStrictEqual(["Cancel", "Try again"]);
  // Business actions keep their 32px drawn size on coarse pointers, with a 44px target.
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await expect.poll(() => getComputedStyle(button("Try again"), "::after").height).toBe("44px");
  expect(button("Try again").getBoundingClientRect().height).toBe(32);
  await userEvent.click(button("Try again"));
  await expect.poll(() => dialogTitle()).toBe("Passkey saved");
  expect(requestPaths(requests, "/api/auth/tenon/passkey/confirm-password")).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(2);
  expect(fieldLayout()).toBe("vertical");
  const input = page.getByRole("textbox", { name: "Name", exact: true }).element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected saved name input");
  }
  expect(input?.value).toBe(DEFAULT_NAME);
  await expect.poll(() => document.activeElement).toBe(input);
  expect([input?.selectionStart, input?.selectionEnd]).toStrictEqual([0, input?.value.length]);
  await userEvent.fill(page.getByRole("textbox", { name: "Name", exact: true }), "  Work laptop ");
  await userEvent.click(button("Done"));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(
    requestPaths(requests, "/api/rpc/account/renamePasskey").map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAVED_ID, name: "Work laptop" } }]);
});
