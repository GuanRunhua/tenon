// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getRouter } from "#/router.tsx";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en" as const,
  appearance: appearanceSchema.parse({}),
  permissions: [],
};
let root: ReturnType<typeof createRoot> | undefined;
const routers: ReturnType<typeof getRouter>[] = [];
const cleanups: (() => void)[] = [];
afterEach(async () => {
  await act(async () => root?.unmount());
  for (const router of routers.splice(0)) {
    router.options.context.queryClient.clear();
  }
  document.body.replaceChildren();
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function getPath(url: RequestInfo | URL) {
  return url instanceof Request
    ? new URL(url.url).pathname
    : String(url).replace(/^https?:\/\/[^/]+/, "");
}
async function mount(
  methods: string[],
  handler: (path: string, options?: RequestInit) => Response | Promise<Response>,
) {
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
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  for (const name of ["scrollBy", "scrollTo"]) {
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value() {} });
    cleanups.push(() => {
      if (previous) {
        Object.defineProperty(HTMLElement.prototype, name, previous);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, name);
      }
    });
  }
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
    if (path === "/api/rpc/account/signInOptions") {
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
  const router = getRouter();
  routers.push(router);
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/sign-in"] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  await router.load();
  root = createRoot(document);
  await act(async () =>
    root?.render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    ),
  );
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="username"]')).not.toBeNull(),
  );
  return { router, fetch };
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
function button(label: string) {
  const control = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent === label,
  );
  if (!control) {
    throw new Error(`Missing button ${label}`);
  }
  return control;
}
async function passwordStep(email = ACCOUNT.email) {
  await fill('input[autocomplete="username"]', email);
  await fill('input[autocomplete="current-password"]', "secret-password");
  await act(async () => button("Sign in").click());
  await vi.waitFor(() =>
    expect(document.querySelector('input[autocomplete="one-time-code"]')).not.toBeNull(),
  );
}

it("keeps the route anonymous until a leading-zero authenticator code succeeds", async () => {
  const { router, fetch } = await mount(["totp", "otp"], () =>
    Response.json({ token: "secret-token", user: { id: ACCOUNT.id } }),
  );
  await passwordStep();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(fetch.mock.calls.filter(([url]) => getPath(url) === "/api/rpc/account/me")).toHaveLength(
    1,
  );
  expect(fetch.mock.calls.some(([url]) => getPath(url).endsWith("send-otp"))).toBe(false);
  expect(document.querySelector('input[autocomplete="current-password"]')).toBeNull();
  expect(document.body.textContent).not.toContain(`Email: ${ACCOUNT.email}`);
  const codeInput = document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]');
  expect(codeInput?.maxLength).toBe(6);
  expect(codeInput?.inputMode).toBe("numeric");
  for (const invalid of ["12345", "0a2345"]) {
    await fill('input[autocomplete="one-time-code"]', invalid);
    await act(async () => button("Verify and sign in").click());
    expect(fetch.mock.calls.some(([url]) => getPath(url).endsWith("verify-totp"))).toBe(false);
  }
  await fill('input[autocomplete="one-time-code"]', "012345");
  await act(async () => button("Verify and sign in").click());
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const request = fetch.mock.calls.find(([url]) => getPath(url).endsWith("verify-totp"));
  expect(readJsonBody(request?.[1]?.body)).toStrictEqual({ code: "012345" });
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
});

it("shows the entered long email destination, auto-sends once across StrictMode and locale changes, and retries a rejected send", async () => {
  const email = `${"a".repeat(60)}@${"b".repeat(50)}.example.test`;
  let sends = 0;
  const { router } = await mount(["otp"], (path) => {
    if (path.endsWith("send-otp")) {
      sends++;
      return sends === 1
        ? Response.json({ code: "OTP_NOT_CONFIGURED" }, { status: 400 })
        : Response.json({ status: true });
    }
    throw new Error("Unexpected request");
  });
  await passwordStep(email);
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Email codes are unavailable"),
  );
  expect(sends).toBe(1);
  const destination = [...document.querySelectorAll("p")].find(
    (paragraph) => paragraph.textContent === `Email: ${email}`,
  );
  expect(destination).toBeDefined();
  // jsdom verifies the explicit wrapping adaptation; physical 390px layout remains an Ego check.
  expect(destination?.classList.contains("break-all")).toBe(true);
  expect(document.body.textContent).toContain("It expires after 3 minutes.");
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(document.body.textContent).toContain("邮件验证码暂不可用");
  expect(document.body.textContent).toContain(`邮箱：${email}`);
  await act(async () => router.options.context.i18n.changeLanguage("en"));
  expect(sends).toBe(1);
  await act(async () => button("Send code").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Code sent."));
  expect(sends).toBe(2);
  expect(document.body.textContent).not.toContain("Email codes are unavailable");
  expect(button("Resend in 10s").disabled).toBe(true);
  expect(router.state.location.pathname).toBe("/sign-in");
  await act(async () => button("Use a backup code").click());
  expect(document.body.textContent).not.toContain(`Email: ${email}`);
  await act(async () => button("Back to password").click());
  expect(document.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe(
    email,
  );
});

const BACKUP_INPUTS = ["AbCdE-FgHiJ", "Next.Form/AbCdE-FgHiJ+long_CASE-sensitive-code"];
it.each(BACKUP_INPUTS)(
  "submits opaque backup code %s and retains field feedback/Back behavior",
  async (code) => {
    expect(BACKUP_INPUTS).toHaveLength(2);
    let verifies = 0;
    const { fetch } = await mount(["totp", "otp"], (path) => {
      if (path.endsWith("verify-backup-code")) {
        verifies++;
        return Response.json(
          { code: "INVALID_BACKUP_CODE", message: "private native" },
          { status: 401 },
        );
      }
      throw new Error("Unexpected request");
    });
    await passwordStep();
    await act(async () => button("Use a backup code").click());
    const input = document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]');
    expect(input?.getAttribute("maxlength")).toBeNull();
    expect(input?.inputMode).toBe("text");
    expect(button("Verify and sign in").getAttribute("aria-disabled")).toBe("true");
    await act(async () => button("Verify and sign in").click());
    expect(verifies).toBe(0);
    await fill('input[autocomplete="one-time-code"]', code);
    await act(async () => button("Verify and sign in").click());
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("That backup code is incorrect or already used"),
    );
    const request = fetch.mock.calls.find(([url]) => getPath(url).endsWith("verify-backup-code"));
    expect(readJsonBody(request?.[1]?.body)).toStrictEqual({ code });
    expect(document.body.textContent).not.toContain("private native");
    await fill('input[autocomplete="one-time-code"]', code + "K");
    expect(document.body.textContent).not.toContain(
      "That backup code is incorrect or already used",
    );
    await act(async () => button("Back to password").click());
    expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
    expect(
      document.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')?.value,
    ).toBe("");
    expect(document.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe(
      ACCOUNT.email,
    );
    expect(verifies).toBe(1);
  },
);

it("keeps a malformed password ACK unconfirmed and does not navigate, retry or cache native secrets", async () => {
  const { router, fetch } = await mount(["totp"], () => {
    throw new Error("Unexpected verification");
  });
  const originalFetch = fetch.getMockImplementation();
  fetch.mockImplementation(async (url, options) => {
    if (getPath(url) === "/api/auth/sign-in/email") {
      return Response.json({ token: { secret: "secret-native-token" }, twoFactorRedirect: true });
    }
    if (originalFetch) {
      return originalFetch(url, options);
    }
    throw new Error("Expected existing sign-in transport");
  });
  await fill('input[autocomplete="username"]', ACCOUNT.email);
  await fill('input[autocomplete="current-password"]', "secret-password");
  await act(async () => button("Sign in").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("We could not confirm the result"),
  );
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
  expect(button("Sign in").getAttribute("aria-disabled")).toBe("true");
  await act(async () => button("Sign in").click());
  expect(
    fetch.mock.calls.filter(([url]) => getPath(url) === "/api/auth/sign-in/email"),
  ).toHaveLength(1);
  const state = JSON.stringify(
    router.options.context.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
  expect(state).not.toMatch(/secret-native-token|secret-password/);
});

it("returns an expired/exhausted challenge to the password step without a new verification attempt", async () => {
  const { fetch } = await mount(["totp"], () =>
    Response.json({ code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" }, { status: 400 }),
  );
  await passwordStep();
  await fill('input[autocomplete="one-time-code"]', "000001");
  await act(async () => button("Verify and sign in").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Too many incorrect codes"));
  expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
  await act(async () => button("Sign in again").click());
  expect(document.querySelector('input[autocomplete="current-password"]')).not.toBeNull();
  expect(fetch.mock.calls.filter(([url]) => getPath(url).endsWith("verify-totp"))).toHaveLength(1);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}
