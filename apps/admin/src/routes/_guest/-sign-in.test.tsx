// @vitest-environment jsdom
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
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
    expect(document.querySelector('input[autocomplete="username webauthn"]')).not.toBeNull(),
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
  await fill('input[autocomplete="username webauthn"]', email);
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
  expect(
    document.querySelector<HTMLInputElement>('input[autocomplete="username webauthn"]')?.value,
  ).toBe(email);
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
    expect(
      document.querySelector<HTMLInputElement>('input[autocomplete="username webauthn"]')?.value,
    ).toBe(ACCOUNT.email);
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
  await fill('input[autocomplete="username webauthn"]', ACCOUNT.email);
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

const AUTHENTICATION_OPTIONS = {
  challenge: "Y2hhbGxlbmdl",
  rpId: "localhost",
  allowCredentials: [],
  userVerification: "preferred",
};
// jsdom has no WebAuthn; the browser library sees these platform entry points instead.
function stubPasskeys(
  get: (options: CredentialRequestOptions) => Promise<unknown>,
  isConditionalMediationAvailable = false,
) {
  const signalUnknownCredential = vi.fn<(options: unknown) => Promise<void>>(async () => {});
  vi.stubGlobal(
    "PublicKeyCredential",
    Object.assign(class {}, {
      isConditionalMediationAvailable: async () => isConditionalMediationAvailable,
      signalUnknownCredential,
    }),
  );
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { get } });
  cleanups.push(() => Reflect.deleteProperty(navigator, "credentials"));
  return { signalUnknownCredential };
}
function createAssertion() {
  const bytes = (value: number) => new Uint8Array([value]).buffer;
  return {
    id: "AQ",
    rawId: bytes(1),
    type: "public-key",
    authenticatorAttachment: "platform",
    response: {
      clientDataJSON: bytes(2),
      authenticatorData: bytes(3),
      signature: bytes(4),
      userHandle: bytes(5),
    },
    getClientExtensionResults: () => ({}),
  };
}
// Passkey sign-in answers its options request and lets each test choose the verification reply.
function passkeyHandler(verify: () => Response) {
  return (path: string) => {
    if (path === "/api/auth/passkey/generate-authenticate-options") {
      return Response.json(AUTHENTICATION_OPTIONS);
    }
    if (path === "/api/auth/passkey/verify-authentication") {
      return verify();
    }
    throw new Error(`Unexpected request ${path}`);
  };
}
const PASSKEY_SESSION = { session: { id: "session" }, user: { id: ACCOUNT.id } };

it("hides the passkey divider and button when the browser has no WebAuthn", async () => {
  await mount(["totp"], () => {
    throw new Error("Unexpected request");
  });
  expect(() => button("Sign in with passkey")).toThrow("Missing button Sign in with passkey");
  expect([...document.querySelectorAll("form div")].some((row) => row.textContent === "or")).toBe(
    false,
  );
});

it("signs in with the passkey button without a second factor, holding both buttons while it waits", async () => {
  const prompt = Promise.withResolvers<unknown>();
  const get = vi.fn<(options: CredentialRequestOptions) => Promise<unknown>>(() => prompt.promise);
  stubPasskeys(get);
  const { router, fetch } = await mount(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  expect(get).not.toHaveBeenCalled();
  await act(async () => button("Sign in with passkey").click());
  await vi.waitFor(() => expect(get).toHaveBeenCalledOnce());
  // The pending label renders on the mutation's next notification, after `get` has been called.
  const pending = await vi.waitFor(() => button("Waiting for passkey…"));
  expect(pending.getAttribute("aria-busy")).toBe("true");
  expect(pending.getAttribute("aria-disabled")).toBe("true");
  expect(button("Sign in").getAttribute("aria-disabled")).toBe("true");
  expect(
    document.querySelector<HTMLInputElement>('input[autocomplete="username webauthn"]')?.disabled,
  ).toBe(true);
  expect(get.mock.calls[0]?.[0].mediation).toBeUndefined();
  await act(async () => prompt.resolve(createAssertion()));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
  expect(fetch.mock.calls.some(([url]) => getPath(url) === "/api/auth/sign-in/email")).toBe(false);
  expect(document.querySelector('input[autocomplete="one-time-code"]')).toBeNull();
  const state = JSON.stringify(
    router.options.context.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
  expect(state).not.toContain("session");
});

it("shows nothing when the passkey prompt is dismissed", async () => {
  const get = vi.fn<() => Promise<unknown>>(async () => {
    throw new DOMException("The operation was not allowed.", "NotAllowedError");
  });
  stubPasskeys(get);
  const { router, fetch } = await mount(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  await act(async () => button("Sign in with passkey").click());
  await vi.waitFor(() =>
    expect(button("Sign in with passkey").getAttribute("aria-busy")).toBe("false"),
  );
  const messageRegion = document
    .querySelector("form")
    ?.closest("[data-form-presentation]")?.previousElementSibling;
  expect(messageRegion?.getAttribute("aria-live")).toBe("polite");
  expect(messageRegion?.textContent).toBe("");
  expect(fetch.mock.calls.some(([url]) => getPath(url).endsWith("verify-authentication"))).toBe(
    false,
  );
  expect(router.state.location.pathname).toBe("/sign-in");
});

it("explains rejected passkeys and lets the browser forget an unregistered one", async () => {
  const get = vi.fn<() => Promise<unknown>>(async () => createAssertion());
  const { signalUnknownCredential } = stubPasskeys(get);
  const replies = [
    Response.json({ code: "PASSKEY_NOT_FOUND", message: "private" }, { status: 401 }),
    Response.json({ code: "ACCOUNT_DISABLED", message: "private" }, { status: 403 }),
    Response.json({ code: "AUTHENTICATION_FAILED", message: "private" }, { status: 401 }),
  ];
  const { router } = await mount(
    ["totp"],
    passkeyHandler(() => {
      const reply = replies.shift();
      if (!reply) {
        throw new Error("Unexpected verification");
      }
      return reply;
    }),
  );
  const expected = [
    "This passkey isn't registered. Sign in with your email and password.",
    "Your account is disabled. Contact your administrator.",
    "Couldn't sign in with this passkey. Try again, or sign in with your password.",
  ];
  expect(expected).toHaveLength(3);
  for (const text of expected) {
    await act(async () => button("Sign in with passkey").click());
    await vi.waitFor(() => expect(document.body.textContent).toContain(text));
  }
  expect(signalUnknownCredential.mock.calls).toStrictEqual([
    [{ rpId: "localhost", credentialId: "AQ" }],
  ]);
  expect(document.body.textContent).not.toContain("private");
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  await act(async () => router.options.context.i18n.changeLanguage("zh-CN"));
  expect(document.body.textContent).toContain("无法使用此通行密钥登录。请重试，或使用密码登录。");
  expect(button("使用通行密钥登录")).toBeDefined();
  expect([...document.querySelectorAll("form div")].some((row) => row.textContent === "或")).toBe(
    true,
  );
});

it("offers saved passkeys in the email field's autofill and signs in when one is chosen", async () => {
  const prompt = Promise.withResolvers<unknown>();
  const get = vi.fn<(options: CredentialRequestOptions) => Promise<unknown>>(() => prompt.promise);
  stubPasskeys(get, true);
  const { router } = await mount(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  await vi.waitFor(() => expect(get).toHaveBeenCalledOnce());
  expect(get.mock.calls[0]?.[0].mediation).toBe("conditional");
  expect(button("Sign in with passkey").getAttribute("aria-disabled")).not.toBe("true");
  expect(button("Sign in").getAttribute("aria-disabled")).not.toBe("true");
  await act(async () => prompt.resolve(createAssertion()));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  expect(getCachedAccount(router.options.context.queryClient)).toStrictEqual(ACCOUNT);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}
