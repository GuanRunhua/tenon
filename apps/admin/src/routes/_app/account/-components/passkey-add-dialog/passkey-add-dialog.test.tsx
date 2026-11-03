// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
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
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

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
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("PublicKeyCredential", class {});
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME_USER_AGENT);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "credentials");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The page's own list read, so a registration that outlives the dialog shows up in it.
function SavedPasskeys() {
  const query = useGetPasskeys();
  return (
    <ul data-testid="saved">
      {query.data?.items.map((item) => (
        <li key={item.id}>{item.name}</li>
      ))}
    </ul>
  );
}

// Real API hooks and the Better Auth client cross the mocked HTTP boundary, and jsdom has no
// WebAuthn, so the browser library sees this stubbed credentials API instead.
async function mountPage(create: () => Promise<unknown>) {
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { create } });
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
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={createQueryClient({ onAuthError() {} })}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(savedNames()).toStrictEqual([CHROME.name]));
  return { requests };
}
function createCredential() {
  const bytes = (value: number) => new Uint8Array([value]).buffer;
  return {
    id: "AQ",
    rawId: bytes(1),
    type: "public-key",
    authenticatorAttachment: "platform",
    response: {
      clientDataJSON: bytes(2),
      attestationObject: bytes(3),
      getTransports: () => ["internal"],
    },
    getClientExtensionResults: () => ({}),
  };
}
function savedNames() {
  return [...document.querySelectorAll('[data-testid="saved"] li')].map((li) => li.textContent);
}
function button(label: string) {
  const value = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
function dialogTitle() {
  return document.querySelector('[role="dialog"] h2')?.textContent;
}
function footerLabels() {
  return [...document.querySelectorAll('[data-slot="dialog-footer"] button')].map(
    (control) => control.textContent,
  );
}
function fieldLayout() {
  return document
    .querySelector('[role="dialog"] [data-form-field]')
    ?.getAttribute("data-form-effective-layout");
}
function requestPaths(requests: { path: string; body: unknown }[], path: string) {
  return requests.filter((request) => request.path === path);
}
async function fill(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector);
  if (!input) {
    throw new Error(`Missing input ${selector}`);
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
// Opens the dialog and confirms the password, which starts the browser prompt.
async function confirmPassword() {
  await act(async () => {
    void openAddDialog({});
  });
  await vi.waitFor(() => expect(dialogTitle()).toBe("Confirm it's you"));
  await fill('input[autocomplete="current-password"]', "secret-current-password");
  await act(async () => button("Continue").click());
}

it("closes an unchanged default name without a prompt, and asks once the name is edited", async () => {
  const { requests } = await mountPage(async () => createCredential());
  await confirmPassword();
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  await vi.waitFor(() => expect(savedNames()).toContain(DEFAULT_NAME));
  await act(async () => button("Close").click());
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());

  await confirmPassword();
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  await fill('input[name="name"]', "Work laptop");
  await act(async () => button("Close").click());
  await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull());
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("keeps Cancel live during the prompt, so closing asks nothing and a late success still lists", async () => {
  const prompt = Promise.withResolvers<unknown>();
  const { requests } = await mountPage(() => prompt.promise);
  await confirmPassword();
  await vi.waitFor(() => expect(footerLabels()).toStrictEqual(["Cancel"]));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "Waiting for your browser…",
  );
  expect(document.querySelector('input[autocomplete="current-password"]')).toBeNull();
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toBe("Follow your browser's prompt"),
  );
  await vi.waitFor(() => expect(button("Cancel").disabled).toBe(false));
  await act(async () => button("Cancel").click());
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  await act(async () => prompt.resolve(createCredential()));
  await vi.waitFor(() => expect(savedNames()).toContain(DEFAULT_NAME));
  expect(requestPaths(requests, "/api/rpc/account/renamePasskey")).toHaveLength(0);
});

it("retries a cancelled prompt without the password, then saves a changed name", async () => {
  const create = vi
    .fn<() => Promise<unknown>>()
    .mockRejectedValueOnce(new DOMException("The operation timed out.", "NotAllowedError"))
    .mockResolvedValueOnce(createCredential());
  const { requests } = await mountPage(create);
  await act(async () => {
    void openAddDialog({});
  });
  await vi.waitFor(() => expect(dialogTitle()).toBe("Confirm it's you"));
  expect(fieldLayout()).toBe("vertical");
  await fill('input[autocomplete="current-password"]', "secret-current-password");
  await act(async () => button("Continue").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("The browser prompt was cancelled or timed out."),
  );
  expect(footerLabels()).toStrictEqual(["Cancel", "Try again"]);
  // Business actions take the footer's own size: the Button default, 44px on coarse pointers.
  expect(button("Try again").className).toContain("h-(--button-height,--spacing(8))");
  expect(button("Try again").className).toContain("pointer-coarse:h-11");
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  expect(requestPaths(requests, "/api/auth/tenon/passkey/confirm-password")).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(2);
  expect(fieldLayout()).toBe("vertical");
  const input = document.querySelector<HTMLInputElement>('input[name="name"]');
  expect(input?.value).toBe(DEFAULT_NAME);
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  expect([input?.selectionStart, input?.selectionEnd]).toStrictEqual([0, input?.value.length]);
  await fill('input[name="name"]', "  Work laptop ");
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(
    requestPaths(requests, "/api/rpc/account/renamePasskey").map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAVED_ID, name: "Work laptop" } }]);
});
