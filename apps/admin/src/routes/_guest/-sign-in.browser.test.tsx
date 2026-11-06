import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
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

// After sign-in the app opens with a compact side menu whose marker slides between items, as on a
// tablet-width screen that allows motion.
beforeEach(async () => {
  await page.viewport(900, 800);
  await setReducedMotion("no-preference");
});
afterEach(async () => {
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
});

// Replaces every emulated media feature, so the colour scheme keeps Playwright's default.
async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}

function getPath(url: RequestInfo | URL) {
  return url instanceof Request
    ? new URL(url.url).pathname
    : String(url).replace(/^https?:\/\/[^/]+/, "");
}

const email = page.getByRole("textbox", { name: "Email" });
const password = page.getByLabelText(/^Password/);
const code = page.getByRole("textbox", { name: /^(6-digit code|Backup code)/ });
// A string given to getByText matches an element's whole text, so a message part is found by a
// pattern, as the old page-text checks did.
function textContaining(text: string) {
  return page.getByText(new RegExp(text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}

// The generated sign-in route, with a second factor for these methods, reading the API from a
// stubbed transport.
async function renderSignIn(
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

async function passwordStep(address = ACCOUNT.email) {
  await userEvent.fill(email, address);
  await userEvent.fill(password, "secret-password");
  await userEvent.click(button("Sign in"));
  await expect.element(code).toBeVisible();
}

function mutationState() {
  return JSON.stringify(
    router?.options.context.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
  );
}

it("keeps the route anonymous until a leading-zero authenticator code succeeds", async () => {
  const { router, fetch } = await renderSignIn(["totp", "otp"], () =>
    Response.json({ token: "secret-token", user: { id: ACCOUNT.id } }),
  );
  await passwordStep();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  expect(fetch.mock.calls.filter(([url]) => getPath(url) === "/api/rpc/account/me")).toHaveLength(
    1,
  );
  expect(fetch.mock.calls.some(([url]) => getPath(url).endsWith("send-otp"))).toBe(false);
  await expect.element(password).not.toBeInTheDocument();
  await expect.element(textContaining(`Email: ${ACCOUNT.email}`)).not.toBeInTheDocument();
  await expect.element(code).toHaveAttribute("maxlength", "6");
  await expect.element(code).toHaveAttribute("inputmode", "numeric");
  for (const invalid of ["12345", "0a2345"]) {
    await userEvent.fill(code, invalid);
    await userEvent.click(button("Verify and sign in"));
    expect(fetch.mock.calls.some(([url]) => getPath(url).endsWith("verify-totp"))).toBe(false);
  }
  await userEvent.fill(code, "012345");
  await userEvent.click(button("Verify and sign in"));
  await expect.poll(() => router.state.location.pathname).toBe("/");
  const request = fetch.mock.calls.find(([url]) => getPath(url).endsWith("verify-totp"));
  expect(readJsonBody(request?.[1]?.body)).toStrictEqual({ code: "012345" });
  await expect
    .poll(() => getCachedAccount(router.options.context.queryClient))
    .toStrictEqual(ACCOUNT);
});

it("shows the entered long email destination, auto-sends once across StrictMode and locale changes, and retries a rejected send", async () => {
  const address = `${"a".repeat(60)}@${"b".repeat(50)}.example.test`;
  let sends = 0;
  const { router } = await renderSignIn(["otp"], (path) => {
    if (path.endsWith("send-otp")) {
      sends++;
      return sends === 1
        ? Response.json({ code: "OTP_NOT_CONFIGURED" }, { status: 400 })
        : Response.json({ status: true });
    }
    throw new Error("Unexpected request");
  });
  await passwordStep(address);
  await expect.element(textContaining("Email codes are unavailable")).toBeVisible();
  expect(sends).toBe(1);
  await expect.element(page.getByText(`Email: ${address}`, { exact: true })).toBeVisible();
  await expect.element(textContaining("It expires after 3 minutes.")).toBeVisible();
  await router.options.context.i18n.changeLanguage("zh-CN");
  await expect.element(textContaining("邮件验证码暂不可用")).toBeVisible();
  await expect.element(textContaining(`邮箱：${address}`)).toBeVisible();
  await router.options.context.i18n.changeLanguage("en");
  await expect.element(button("Send code")).toBeVisible();
  expect(sends).toBe(1);
  await userEvent.click(button("Send code"));
  await expect.element(textContaining("Code sent.")).toBeVisible();
  expect(sends).toBe(2);
  await expect.element(textContaining("Email codes are unavailable")).not.toBeInTheDocument();
  await expect.element(button("Resend in 10s")).toBeDisabled();
  expect(router.state.location.pathname).toBe("/sign-in");
  await userEvent.click(button("Use a backup code"));
  await expect.element(textContaining(`Email: ${address}`)).not.toBeInTheDocument();
  await userEvent.click(button("Back to password"));
  await expect.element(email).toHaveValue(address);
});

const BACKUP_INPUTS = ["AbCdE-FgHiJ", "Next.Form/AbCdE-FgHiJ+long_CASE-sensitive-code"];
it.each(BACKUP_INPUTS)(
  "submits opaque backup code %s and retains field feedback/Back behavior",
  async (backupCode) => {
    expect(BACKUP_INPUTS).toHaveLength(2);
    let verifies = 0;
    const { fetch } = await renderSignIn(["totp", "otp"], (path) => {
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
    await userEvent.click(button("Use a backup code"));
    await expect.element(code).toHaveAccessibleName(/^Backup code/);
    await expect.element(code).not.toHaveAttribute("maxlength");
    await expect.element(code).toHaveAttribute("inputmode", "text");
    const verify = button("Verify and sign in");
    await expect.element(verify).toHaveAttribute("aria-disabled", "true");
    // The button stays focusable while disabled; forcing presses it without waiting for it.
    await userEvent.click(verify, { force: true });
    expect(verifies).toBe(0);
    await userEvent.fill(code, backupCode);
    await userEvent.click(verify);
    await expect
      .element(textContaining("That backup code is incorrect or already used"))
      .toBeVisible();
    const request = fetch.mock.calls.find(([url]) => getPath(url).endsWith("verify-backup-code"));
    expect(readJsonBody(request?.[1]?.body)).toStrictEqual({ code: backupCode });
    await expect.element(textContaining("private native")).not.toBeInTheDocument();
    await userEvent.fill(code, backupCode + "K");
    await expect
      .element(textContaining("That backup code is incorrect or already used"))
      .not.toBeInTheDocument();
    await userEvent.click(button("Back to password"));
    await expect.element(code).not.toBeInTheDocument();
    await expect.element(password).toHaveValue("");
    await expect.element(email).toHaveValue(ACCOUNT.email);
    expect(verifies).toBe(1);
  },
);

it("keeps a malformed password ACK unconfirmed and does not navigate, retry or cache native secrets", async () => {
  const { router, fetch } = await renderSignIn(["totp"], () => {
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
  await userEvent.fill(email, ACCOUNT.email);
  await userEvent.fill(password, "secret-password");
  await userEvent.click(button("Sign in"));
  await expect.element(textContaining("We could not confirm the result")).toBeVisible();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  await expect.element(code).not.toBeInTheDocument();
  await expect.element(button("Sign in")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Sign in"), { force: true });
  expect(
    fetch.mock.calls.filter(([url]) => getPath(url) === "/api/auth/sign-in/email"),
  ).toHaveLength(1);
  expect(mutationState()).not.toMatch(/secret-native-token|secret-password/);
});

it("returns an expired/exhausted challenge to the password step without a new verification attempt", async () => {
  const { fetch } = await renderSignIn(["totp"], () =>
    Response.json({ code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" }, { status: 400 }),
  );
  await passwordStep();
  await userEvent.fill(code, "000001");
  await userEvent.click(button("Verify and sign in"));
  await expect.element(textContaining("Too many incorrect codes")).toBeVisible();
  await expect.element(code).not.toBeInTheDocument();
  await userEvent.click(button("Sign in again"));
  await expect.element(password).toBeVisible();
  expect(fetch.mock.calls.filter(([url]) => getPath(url).endsWith("verify-totp"))).toHaveLength(1);
});

const AUTHENTICATION_OPTIONS = {
  challenge: "Y2hhbGxlbmdl",
  rpId: "localhost",
  allowCredentials: [],
  userVerification: "preferred",
};
// Chromium has WebAuthn but no one to answer its prompt, so each test answers the prompt itself
// and decides whether the email field's passkey autofill is available.
function stubPasskeys(
  get: (options?: CredentialRequestOptions) => Promise<Credential | null>,
  isConditionalMediationAvailable = false,
) {
  vi.spyOn(PublicKeyCredential, "isConditionalMediationAvailable").mockResolvedValue(
    isConditionalMediationAvailable,
  );
  const signalUnknownCredential = vi
    .spyOn(PublicKeyCredential, "signalUnknownCredential")
    .mockResolvedValue();
  vi.spyOn(navigator.credentials, "get").mockImplementation(get);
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
  // A browser without WebAuthn has no PublicKeyCredential.
  vi.stubGlobal("PublicKeyCredential", undefined);
  await renderSignIn(["totp"], () => {
    throw new Error("Unexpected request");
  });
  await expect.element(button("Sign in")).toBeVisible();
  await expect.element(button("Sign in with passkey")).not.toBeInTheDocument();
  await expect.element(page.getByText("or", { exact: true })).not.toBeInTheDocument();
});

it("signs in with the passkey button without a second factor, holding both buttons while it waits", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const get = vi.fn<(options?: CredentialRequestOptions) => Promise<Credential | null>>(
    () => prompt.promise,
  );
  stubPasskeys(get);
  const { router, fetch } = await renderSignIn(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  expect(get).not.toHaveBeenCalled();
  await userEvent.click(button("Sign in with passkey"));
  await expect.poll(() => get).toHaveBeenCalledOnce();
  // The pending label renders on the mutation's next notification, after `get` has been called.
  const pending = button("Waiting for passkey…");
  await expect.element(pending).toHaveAttribute("aria-busy", "true");
  await expect.element(pending).toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Sign in")).toHaveAttribute("aria-disabled", "true");
  await expect.element(email).toBeDisabled();
  expect(get.mock.calls[0]?.[0]?.mediation).toBeUndefined();
  prompt.resolve(createAssertion());
  await expect.poll(() => router.state.location.pathname).toBe("/");
  await expect
    .poll(() => getCachedAccount(router.options.context.queryClient))
    .toStrictEqual(ACCOUNT);
  expect(fetch.mock.calls.some(([url]) => getPath(url) === "/api/auth/sign-in/email")).toBe(false);
  await expect.element(code).not.toBeInTheDocument();
  expect(mutationState()).not.toContain("session");
});

it("shows nothing when the passkey prompt is dismissed", async () => {
  const get = vi.fn<() => Promise<Credential | null>>(async () => {
    throw new DOMException("The operation was not allowed.", "NotAllowedError");
  });
  stubPasskeys(get);
  const { router, fetch } = await renderSignIn(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  await userEvent.click(button("Sign in with passkey"));
  await expect.poll(() => get).toHaveBeenCalledOnce();
  await expect.element(button("Sign in with passkey")).toHaveAttribute("aria-busy", "false");
  // The form's polite message region has no role or name; it sits just before the form's
  // presentation wrapper.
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
  const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
  const { signalUnknownCredential } = stubPasskeys(get);
  const replies = [
    Response.json({ code: "PASSKEY_NOT_FOUND", message: "private" }, { status: 401 }),
    Response.json({ code: "ACCOUNT_DISABLED", message: "private" }, { status: 403 }),
    Response.json({ code: "AUTHENTICATION_FAILED", message: "private" }, { status: 401 }),
  ];
  const { router } = await renderSignIn(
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
    await userEvent.click(button("Sign in with passkey"));
    await expect.element(textContaining(text)).toBeVisible();
  }
  expect(signalUnknownCredential.mock.calls).toStrictEqual([
    [{ rpId: "localhost", credentialId: "AQ" }],
  ]);
  await expect.element(textContaining("private")).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  await router.options.context.i18n.changeLanguage("zh-CN");
  await expect
    .element(textContaining("无法使用此通行密钥登录。请重试，或使用密码登录。"))
    .toBeVisible();
  await expect.element(button("使用通行密钥登录")).toBeVisible();
  await expect.element(page.getByText("或", { exact: true })).toBeVisible();
});

it("offers saved passkeys in the email field's autofill and signs in when one is chosen", async () => {
  const prompt = Promise.withResolvers<Credential | null>();
  const get = vi.fn<(options?: CredentialRequestOptions) => Promise<Credential | null>>(
    () => prompt.promise,
  );
  stubPasskeys(get, true);
  const { router } = await renderSignIn(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  await expect.poll(() => get).toHaveBeenCalledOnce();
  expect(get.mock.calls[0]?.[0]?.mediation).toBe("conditional");
  await expect.element(button("Sign in with passkey")).not.toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Sign in")).not.toHaveAttribute("aria-disabled", "true");
  prompt.resolve(createAssertion());
  await expect.poll(() => router.state.location.pathname).toBe("/");
  await expect
    .poll(() => getCachedAccount(router.options.context.queryClient))
    .toStrictEqual(ACCOUNT);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}
