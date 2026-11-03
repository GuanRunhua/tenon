// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { message } from "#/lib/instances/message.instance.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";

import { AccountPasskeys } from "./account-passkeys.tsx";

const SAFARI = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  name: "Safari · iOS",
  createdAt: "2026-10-08T07:05:00Z",
};
const CHROME = {
  id: "019a17e4-3c4b-7000-8000-000000000032",
  name: "Chrome · macOS",
  createdAt: "2026-10-03T22:42:00Z",
};
const SAVED_ID = "019a17e4-3c4b-7000-8000-000000000033";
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
const cleanups: (() => void)[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Request = { path: string; query: URLSearchParams; body: unknown };
type Handler = (request: Request) => Response | Promise<Response> | undefined;

// The real oRPC and Better Auth clients run against fetch; each test answers only what it changes.
async function mount({
  items = [SAFARI, CHROME],
  twoFactorEnabled = false,
  language = "en",
  handle = () => undefined,
}: { items?: unknown[]; twoFactorEnabled?: boolean; language?: string; handle?: Handler } = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const requests: Request[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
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
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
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
  await vi.waitFor(() => expect(document.querySelector('[role="status"]')).toBeNull());
  return { requests, queryClient };
}

// jsdom has no WebAuthn; the browser library sees these platform entry points instead.
function stubWebAuthn(create: (options: CredentialCreationOptions) => Promise<unknown>) {
  vi.stubGlobal("PublicKeyCredential", class {});
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { create } });
  cleanups.push(() => Reflect.deleteProperty(navigator, "credentials"));
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME_USER_AGENT);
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
// Registration answers every native step with success unless a test overrides one.
function registration(overrides: Partial<Record<string, () => Response>> = {}): Handler {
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

function button(label: string) {
  const control = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      candidate.textContent === label || candidate.getAttribute("aria-label") === label,
  );
  if (!control) {
    throw new Error(`Missing button ${label}`);
  }
  return control;
}
function dialog() {
  const element = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!element) {
    throw new Error("Expected dialog");
  }
  return element;
}
function dialogTitle() {
  return document.querySelector('[role="dialog"] h2')?.textContent;
}
function footerLabels() {
  return [...dialog().querySelectorAll('[data-slot="dialog-footer"] button')].map(
    (control) => control.textContent,
  );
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
async function confirmPassword() {
  await act(async () => button("Add passkey").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Confirm it's you"));
  await fill('[role="dialog"] input[autocomplete="current-password"]', "secret-current-password");
  await act(async () => button("Continue").click());
}

it("lists passkeys by name and creation time with actions named after each passkey", async () => {
  stubWebAuthn(async () => createCredential());
  await mount();
  const list = document.querySelector('ul[aria-label="Passkeys"]');
  expect(
    [...(list?.querySelectorAll("li") ?? [])].map(
      (item) => item.querySelector("span")?.textContent,
    ),
  ).toStrictEqual(["Safari · iOS", "Chrome · macOS"]);
  expect(list?.textContent).toContain("Added ");
  expect(button("Rename Safari · iOS").textContent).toBe("Rename");
  expect(button("Delete Chrome · macOS").textContent).toBe("Delete");
  expect(document.body.textContent).toContain("instead of your password.");
  expect(document.body.textContent).not.toContain("can't create passkeys");
});

it("mentions the skipped code when two-factor authentication is on", async () => {
  stubWebAuthn(async () => createCredential());
  await mount({ twoFactorEnabled: true });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("instead of your password and code."),
  );
});

it("keeps passkeys manageable without WebAuthn and replaces Add passkey with a note", async () => {
  await mount();
  expect(document.body.textContent).toContain(
    "This browser can't create passkeys. You can still rename or delete your passkeys here.",
  );
  expect(() => button("Add passkey")).toThrow("Missing button Add passkey");
  expect(button("Rename Safari · iOS")).toBeDefined();
  expect(button("Delete Safari · iOS")).toBeDefined();
  await act(async () => root?.unmount());
  await mount({ items: [] });
  expect(document.body.textContent).toContain(
    "Use a browser or device that supports passkeys to add one.",
  );
  expect(document.body.textContent).not.toContain("No passkeys yet.");
});

it("shows the empty state and keeps Add passkey when the list cannot load", async () => {
  stubWebAuthn(async () => createCredential());
  let isOffline = true;
  await mount({
    items: [],
    handle: ({ path }) => {
      if (path === "/api/rpc/account/listPasskeys" && isOffline) {
        throw new TypeError("offline");
      }
      return undefined;
    },
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Your passkeys couldn't be loaded."),
  );
  expect(button("Add passkey")).toBeDefined();
  isOffline = false;
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("No passkeys yet."));
  expect(document.body.textContent).not.toContain("Your passkeys couldn't be loaded.");
});

it("adds a passkey in three steps with a numbered default name, keeping it when unchanged", async () => {
  const create = vi.fn<() => Promise<unknown>>(async () => createCredential());
  stubWebAuthn(create);
  const { requests, queryClient } = await mount({ handle: registration() });
  await act(async () => button("Add passkey").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Confirm it's you"));
  expect(
    dialog().querySelector("[data-form-field]")?.getAttribute("data-form-effective-layout"),
  ).toBe("vertical");
  expect(footerLabels()).toStrictEqual(["Cancel", "Continue"]);
  await fill('[role="dialog"] input[autocomplete="current-password"]', "secret-current-password");
  await act(async () => button("Continue").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  const native = requests.filter(({ path }) => path.startsWith("/api/auth/"));
  expect(native.map(({ path }) => path)).toStrictEqual([
    "/api/auth/tenon/passkey/confirm-password",
    "/api/auth/passkey/generate-register-options",
    "/api/auth/passkey/verify-registration",
  ]);
  expect(native[0]?.body).toStrictEqual({ password: "secret-current-password" });
  expect(native[1]?.query.get("name")).toBe("Chrome · macOS (2)");
  expect(native[1]?.query.has("authenticatorAttachment")).toBe(false);
  expect(native[2]?.body).toMatchObject({ name: "Chrome · macOS (2)" });
  expect(create).toHaveBeenCalledOnce();
  const input = dialog().querySelector<HTMLInputElement>('input[name="name"]');
  expect(input?.value).toBe("Chrome · macOS (2)");
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  expect([input?.selectionStart, input?.selectionEnd]).toStrictEqual([0, input?.value.length]);
  expect(dialog().textContent).toContain("You can rename it later.");
  expect(footerLabels()).toStrictEqual(["Done"]);
  const state = JSON.stringify(
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
  expect(state).not.toMatch(/secret-current-password|public/);
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
  const paths = requests.map(({ path }) => path);
  expect(paths.lastIndexOf("/api/rpc/account/listPasskeys")).toBeGreaterThan(
    paths.indexOf("/api/auth/passkey/verify-registration"),
  );
});

it("renames the saved passkey when Done follows a changed name", async () => {
  stubWebAuthn(async () => createCredential());
  const { requests } = await mount({ items: [], handle: registration() });
  await confirmPassword();
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  await fill('[role="dialog"] input[name="name"]', "   ");
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(dialog().textContent).toContain("Enter a name."));
  await fill('[role="dialog"] input[name="name"]', "  Work laptop ");
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/renamePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAVED_ID, name: "Work laptop" } }]);
});

it("keeps the browser step after a cancelled prompt and retries without the password", async () => {
  const prompt = Promise.withResolvers<unknown>();
  const create = vi
    .fn<() => Promise<unknown>>()
    .mockReturnValueOnce(prompt.promise)
    .mockResolvedValueOnce(createCredential());
  stubWebAuthn(create);
  const { requests } = await mount({ handle: registration() });
  await confirmPassword();
  await vi.waitFor(() => expect(dialog().textContent).toContain("Waiting for your browser…"));
  expect(dialogTitle()).toBe("Follow your browser's prompt");
  expect(footerLabels()).toStrictEqual(["Cancel"]);
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toBe("Follow your browser's prompt"),
  );
  await act(async () =>
    prompt.reject(new DOMException("The operation timed out.", "NotAllowedError")),
  );
  await vi.waitFor(() =>
    expect(dialog().textContent).toContain("The browser prompt was cancelled or timed out."),
  );
  expect(
    [...dialog().querySelectorAll('[aria-live="polite"]')].some((region) =>
      region.textContent?.includes("cancelled or timed out"),
    ),
  ).toBe(true);
  expect(footerLabels()).toStrictEqual(["Cancel", "Try again"]);
  await act(async () => button("Try again").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Passkey saved"));
  expect(
    requests.filter(({ path }) => path === "/api/auth/tenon/passkey/confirm-password"),
  ).toHaveLength(1);
  expect(create).toHaveBeenCalledTimes(2);
});

it("still rereads the list after Cancel closes the dialog while the browser prompt finishes", async () => {
  const prompt = Promise.withResolvers<unknown>();
  stubWebAuthn(() => prompt.promise);
  const { requests } = await mount({ handle: registration() });
  await confirmPassword();
  await vi.waitFor(() => expect(footerLabels()).toStrictEqual(["Cancel"]));
  await act(async () => button("Cancel").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  await act(async () => prompt.resolve(createCredential()));
  await vi.waitFor(() => {
    const paths = requests.map(({ path }) => path);
    expect(paths.lastIndexOf("/api/rpc/account/listPasskeys")).toBeGreaterThan(
      paths.indexOf("/api/auth/passkey/verify-registration"),
    );
  });
  expect(
    requests.find(({ path }) => path === "/api/auth/passkey/verify-registration")?.body,
  ).toMatchObject({ name: "Chrome · macOS (2)" });
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
});

it("offers another device or key when this authenticator already holds the account's passkey", async () => {
  const create = vi.fn<() => Promise<unknown>>(async () => {
    throw new DOMException("Already registered.", "InvalidStateError");
  });
  stubWebAuthn(create);
  const { requests } = await mount({ handle: registration() });
  await confirmPassword();
  await vi.waitFor(() =>
    expect(dialog().textContent).toContain(
      "Your account already has a passkey in this password manager or on this security key.",
    ),
  );
  expect(footerLabels()).toStrictEqual(["Cancel", "Use another device or key", "Done"]);
  await act(async () => button("Use another device or key").click());
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  const options = requests.filter(
    ({ path }) => path === "/api/auth/passkey/generate-register-options",
  );
  expect(options.map(({ query }) => query.get("authenticatorAttachment"))).toStrictEqual([
    null,
    "cross-platform",
  ]);
  await vi.waitFor(() => expect(footerLabels()).toContain("Done"));
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
});

it("locks retry with reload recovery when a saved passkey cannot be confirmed", async () => {
  stubWebAuthn(async () => createCredential());
  await mount({
    handle: registration({
      "/api/auth/passkey/verify-registration": () => {
        throw new TypeError("connection lost");
      },
    }),
  });
  await confirmPassword();
  await vi.waitFor(() =>
    expect(dialog().textContent).toContain("We could not confirm the result."),
  );
  expect(dialogTitle()).toBe("Follow your browser's prompt");
  expect(footerLabels()).toStrictEqual(["Cancel"]);
  expect(button("Reload page")).toBeDefined();
});

it("returns to password confirmation with the expiry message when the grant has lapsed", async () => {
  const create = vi.fn<() => Promise<unknown>>(async () => createCredential());
  stubWebAuthn(create);
  await mount({
    handle: registration({
      "/api/auth/passkey/generate-register-options": () =>
        Response.json(
          { code: "PASSKEY_CONFIRMATION_REQUIRED", message: "private" },
          { status: 403 },
        ),
    }),
  });
  await confirmPassword();
  await vi.waitFor(() =>
    expect(dialog().textContent).toContain("Your password confirmation has expired."),
  );
  expect(dialogTitle()).toBe("Confirm it's you");
  expect(
    dialog().querySelector<HTMLInputElement>('input[autocomplete="current-password"]')?.value,
  ).toBe("");
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Confirm it's you"));
  expect(create).not.toHaveBeenCalled();
  expect(dialog().textContent).not.toContain("private");
});

it("keeps a wrong confirmation password on its field", async () => {
  stubWebAuthn(async () => createCredential());
  await mount({
    handle: registration({
      "/api/auth/tenon/passkey/confirm-password": () =>
        Response.json({ code: "INVALID_PASSWORD" }, { status: 400 }),
    }),
  });
  await confirmPassword();
  await vi.waitFor(() =>
    expect(dialog().textContent).toContain("The current password is incorrect."),
  );
  const input = dialog().querySelector<HTMLInputElement>('input[autocomplete="current-password"]');
  expect(input?.getAttribute("aria-invalid")).toBe("true");
  const describedBy = input?.getAttribute("aria-describedby")?.split(" ") ?? [];
  expect(
    describedBy.some((id) => document.getElementById(id)?.textContent?.includes("incorrect")),
  ).toBe(true);
  expect(dialogTitle()).toBe("Confirm it's you");
});

it("renames a passkey in its own dialog and announces the new name", async () => {
  const success = vi.spyOn(message, "success");
  const { requests } = await mount({
    handle: ({ path }) =>
      path === "/api/rpc/account/renamePasskey"
        ? Response.json({ json: { passkeyId: SAFARI.id } })
        : undefined,
  });
  await act(async () => button("Rename Safari · iOS").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("Rename “Safari · iOS”"));
  const input = dialog().querySelector<HTMLInputElement>('input[name="name"]');
  expect(input?.value).toBe("Safari · iOS");
  await fill('[role="dialog"] input[name="name"]', "");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(dialog().textContent).toContain("Enter a name."));
  expect(requests.some(({ path }) => path === "/api/rpc/account/renamePasskey")).toBe(false);
  await fill('[role="dialog"] input[name="name"]', "Safari · iPhone");
  await act(async () => button("Save").click());
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/renamePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAFARI.id, name: "Safari · iPhone" } }]);
  expect(success).toHaveBeenCalledWith("Renamed to Safari · iPhone");
});

it("confirms deletion from Cancel and names the deleted passkey", async () => {
  const success = vi.spyOn(message, "success");
  const { requests } = await mount({
    handle: ({ path }) =>
      path === "/api/rpc/account/removePasskey"
        ? Response.json({ json: { passkeyId: SAFARI.id } })
        : undefined,
  });
  await act(async () => button("Delete Safari · iOS").click());
  const confirmation = await vi.waitFor(() => {
    const element = document.querySelector('[role="alertdialog"]');
    expect(element).not.toBeNull();
    return element;
  });
  expect(confirmation?.querySelector("h2")?.textContent).toBe("Delete “Safari · iOS”?");
  expect(confirmation?.textContent).toContain("You can still sign in with your password.");
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Cancel"));
  const remove = [...(confirmation?.querySelectorAll("button") ?? [])].find(
    (control) => control.textContent === "Delete",
  );
  await act(async () => remove?.click());
  await vi.waitFor(() => expect(success).toHaveBeenCalledWith("Deleted Safari · iOS"));
  expect(
    requests
      .filter(({ path }) => path === "/api/rpc/account/removePasskey")
      .map(({ body }) => body),
  ).toStrictEqual([{ json: { passkeyId: SAFARI.id } }]);
});

it("renders the section and the add dialog in Chinese", async () => {
  stubWebAuthn(async () => createCredential());
  await mount({ language: "zh-CN" });
  expect(document.querySelector("h3")?.textContent).toBe("通行密钥");
  expect(document.body.textContent).toContain("使用指纹、面容或屏幕锁登录，无需输入密码。");
  expect(button("重命名 Safari · iOS").textContent).toBe("重命名");
  expect(button("删除 Safari · iOS").textContent).toBe("删除");
  expect(document.body.textContent).toContain("添加于 ");
  await act(async () => button("添加通行密钥").click());
  await vi.waitFor(() => expect(dialogTitle()).toBe("确认是你本人"));
  expect(dialog().textContent).toContain("输入当前密码，为你的账号添加通行密钥。");
  expect(footerLabels()).toStrictEqual(["取消", "继续"]);
});
