import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { getCachedAccount } from "#/lib/apis/account/me.api.ts";
import {
  ACCOUNT,
  button,
  code,
  email,
  getPath,
  mutationState,
  renderSignIn,
  resetSignIn,
  setUpSignIn,
  textContaining,
} from "#test/sign-in.tsx";

beforeEach(setUpSignIn);
afterEach(resetSignIn);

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

it("replaces the sign-in heading with the result while the page opens, and retries only the navigation when it fails", async () => {
  const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
  stubPasskeys(get);
  const { router, fetch } = await renderSignIn(
    ["totp"],
    passkeyHandler(() => Response.json(PASSKEY_SESSION)),
  );
  const opening = Promise.withResolvers<never>();
  const navigate = vi.spyOn(router, "navigate").mockReturnValueOnce(opening.promise);
  await userEvent.click(button("Sign in with passkey"));
  await expect.element(textContaining("Opening your page…")).toBeVisible();
  expect(
    page
      .getByRole("heading", { level: 1 })
      .elements()
      .map((heading) => heading.textContent),
  ).toStrictEqual(["Signed in"]);
  // The finished steps lead to the one still running.
  expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .elements()
      .map((item) => item.textContent),
  ).toStrictEqual(["Passkey verified", "Session started", "Opening your page…"]);
  expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
  // The page opens after the next one has preloaded.
  await expect.poll(() => navigate).toHaveBeenCalled();
  opening.reject(new Error("navigation failed"));
  await expect
    .element(textContaining("The next page didn't open. You're still signed in."))
    .toBeVisible();
  await expect.element(button("Continue")).toHaveFocus();
  await userEvent.click(button("Continue"));
  await expect.poll(() => router.state.location.pathname).toBe("/");
  expect(navigate).toHaveBeenCalledTimes(2);
  expect(
    fetch.mock.calls.filter(([url]) => getPath(url).endsWith("verify-authentication")),
  ).toHaveLength(1);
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
  // The browser offers saved passkeys only in a field that asks for webauthn autofill.
  await expect.element(email).toHaveAttribute("autocomplete", "username webauthn");
  await expect.element(button("Sign in with passkey")).not.toHaveAttribute("aria-disabled", "true");
  await expect.element(button("Sign in")).not.toHaveAttribute("aria-disabled", "true");
  prompt.resolve(createAssertion());
  await expect.poll(() => router.state.location.pathname).toBe("/");
  await expect
    .poll(() => getCachedAccount(router.options.context.queryClient))
    .toStrictEqual(ACCOUNT);
});

const AUTOFILL_OPTION_FAILURES = [
  ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["503", () => new Response(null, { status: 503 })],
  ["an answer without options", () => Response.json(null)],
] as const;
it.each(AUTOFILL_OPTION_FAILURES)(
  "keeps the form usable and quiet when autofill's options read fails with %s",
  async (_name, answer) => {
    expect(AUTOFILL_OPTION_FAILURES).toHaveLength(3);
    const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
    stubPasskeys(get, true);
    const { router, fetch } = await renderSignIn(["totp"], (path) => {
      if (path === "/api/auth/passkey/generate-authenticate-options") {
        return answer();
      }
      throw new Error(`Unexpected request ${path}`);
    });
    await expect
      .poll(() =>
        fetch.mock.calls.some(
          ([url]) => getPath(url) === "/api/auth/passkey/generate-authenticate-options",
        ),
      )
      .toBe(true);
    // The buttons stay enabled while autofill waits, so only its settled outcome proves anything.
    await expect
      .poll(() => router.options.context.queryClient.getMutationCache().getAll()[0]?.state.status)
      .toBeOneOf(["success", "error"]);
    await userEvent.hover(document.body);
    await expect.element(button("Sign in")).not.toHaveAttribute("aria-disabled", "true");
    await expect
      .element(button("Sign in with passkey"))
      .not.toHaveAttribute("aria-disabled", "true");
    // No form message and no read error: form messages are alerts inside the polite region.
    expect(document.querySelectorAll('[aria-live="polite"] > [data-slot="alert"]')).toHaveLength(0);
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(get).not.toHaveBeenCalled();
  },
);

const AUTOFILL_VERIFICATION_FAILURES = [
  [
    "a rejected passkey",
    () => Response.json({ code: "AUTHENTICATION_FAILED", message: "private" }, { status: 401 }),
    "Couldn't sign in with this passkey. Try again, or sign in with your password.",
  ],
  [
    "a malformed session",
    () => Response.json({ session: null }),
    "We could not confirm the result.",
  ],
] as const;
it.each(AUTOFILL_VERIFICATION_FAILURES)(
  "shows %s after a passkey is chosen from autofill",
  async (_name, verify, text) => {
    expect(AUTOFILL_VERIFICATION_FAILURES).toHaveLength(2);
    const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
    stubPasskeys(get, true);
    const { router } = await renderSignIn(["totp"], passkeyHandler(verify));
    await expect.element(textContaining(text)).toBeVisible();
    expect(get).toHaveBeenCalledOnce();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
  },
);

it("locks the form when the reply to a passkey chosen from autofill is lost", async () => {
  const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
  stubPasskeys(get, true);
  const { router } = await renderSignIn(["totp"], (path) => {
    if (path === "/api/auth/passkey/generate-authenticate-options") {
      return Response.json(AUTHENTICATION_OPTIONS);
    }
    if (path === "/api/auth/passkey/verify-authentication") {
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    throw new Error(`Unexpected request ${path}`);
  });
  // The passkey client reports the lost reply as a cancelled prompt; only the recorder knows.
  await expect.element(textContaining("We could not confirm the result")).toBeVisible();
  await expect.element(button("Sign in")).toHaveAttribute("aria-disabled", "true");
  expect(get).toHaveBeenCalledOnce();
  expect(router.state.location.pathname).toBe("/sign-in");
  expect(getCachedAccount(router.options.context.queryClient)).toBeUndefined();
});

it("shows the passkey button's failure when its options read fails", async () => {
  const get = vi.fn<() => Promise<Credential | null>>(async () => createAssertion());
  stubPasskeys(get);
  const { fetch } = await renderSignIn(["totp"], (path) => {
    if (path === "/api/auth/passkey/generate-authenticate-options") {
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    throw new Error(`Unexpected request ${path}`);
  });
  await userEvent.click(button("Sign in with passkey"));
  await expect.element(textContaining("We could not confirm the result")).toBeVisible();
  expect(
    fetch.mock.calls.filter(
      ([url]) => getPath(url) === "/api/auth/passkey/generate-authenticate-options",
    ),
  ).toHaveLength(1);
  expect(get).not.toHaveBeenCalled();
});
