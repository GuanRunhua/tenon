import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vite-plus/test";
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
import { TENON_ERRORS } from "@tenon/exceptions";

beforeEach(setUpSignIn);
afterEach(resetSignIn);

const password = page.getByLabelText(/^Password/);

async function passwordStep(address = ACCOUNT.email) {
  await userEvent.fill(email, address);
  await userEvent.fill(password, "secret-password");
  await userEvent.click(button("Sign in"));
  await expect.element(code).toBeVisible();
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

it.each([
  {
    error: TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD,
    status: 401,
    message: "Incorrect email or password.",
    referenceCount: 0,
  },
  {
    error: TENON_ERRORS.INTERNAL_SERVER_ERROR,
    status: 500,
    message: "Something went wrong. Please try again.",
    referenceCount: 1,
  },
])("shows password sign-in feedback for $error.code", async (testCase) => {
  const { fetch } = await renderSignIn([], () => Response.json({}));
  const originalFetch = fetch.getMockImplementation();
  if (!originalFetch) {
    throw new Error("Expected existing sign-in transport");
  }
  fetch.mockImplementation(async (url, options) =>
    getPath(url) === "/api/auth/sign-in/email"
      ? Response.json(
          { code: testCase.error.code, message: "Native diagnostic text" },
          { status: testCase.status, headers: { "x-request-id": "password-request-id" } },
        )
      : originalFetch(url, options),
  );
  await userEvent.fill(email, ACCOUNT.email);
  await userEvent.fill(password, "secret-password");
  await userEvent.click(button("Sign in"));
  await expect.element(page.getByText(testCase.message, { exact: true })).toBeVisible();
  const errorCode = page.getByText(`Error ${testCase.error.codeNumber}`, { exact: true });
  const requestId = page.getByText("password-request-id", { exact: true });
  expect(errorCode.elements()).toHaveLength(testCase.referenceCount);
  expect(requestId.elements()).toHaveLength(testCase.referenceCount);
});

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

it("refuses every submit in email mode before a code is sent, and validates an empty code", async () => {
  let sends = 0;
  const { fetch } = await renderSignIn(["otp"], (path) => {
    if (path.endsWith("send-otp")) {
      sends++;
      return sends === 1
        ? Response.json({ code: "OTP_NOT_CONFIGURED" }, { status: 400 })
        : Response.json({ status: true });
    }
    if (path.endsWith("verify-otp")) {
      return Response.json({ code: "INVALID_CODE" }, { status: 401 });
    }
    throw new Error("Unexpected request");
  });
  const verifies = () => fetch.mock.calls.filter(([url]) => getPath(url).endsWith("verify-otp"));
  const submitForm = () => code.element().closest("form")?.requestSubmit();
  await passwordStep();
  await expect.element(textContaining("Email codes are unavailable")).toBeVisible();
  const verify = button("Verify and sign in");
  await expect.element(verify).toHaveAttribute("aria-disabled", "true");
  // No code was sent yet, so the form itself refuses a submit: nothing is sent and nothing validates.
  submitForm();
  await userEvent.fill(code, "123456");
  await expect.element(verify).toHaveAttribute("aria-disabled", "true");
  submitForm();
  // One real input round trip lets a started submit validate or reach the transport.
  await userEvent.hover(document.body);
  expect(verifies()).toHaveLength(0);
  expect(code.element().getAttribute("aria-invalid")).not.toBe("true");
  await userEvent.click(button("Send code"));
  await expect.element(textContaining("Code sent.")).toBeVisible();
  // Sending cleared the typed code. A form submit still validates an empty code and shows its
  // message. Enter clicks the disabled Verify button, which cancels the submit.
  await expect.element(code).toHaveValue("");
  await expect.element(verify).toHaveAttribute("aria-disabled", "true");
  submitForm();
  await expect.element(code).toHaveAttribute("aria-invalid", "true");
  await expect.element(code).toHaveAccessibleDescription(/This field is required\./);
  await userEvent.click(code);
  await userEvent.keyboard("{Enter}");
  await userEvent.hover(document.body);
  expect(verifies()).toHaveLength(0);
  await userEvent.fill(code, "123456");
  await userEvent.click(verify);
  await expect.element(textContaining("incorrect")).toBeVisible();
  expect(verifies()).toHaveLength(1);
});

it("clears the earlier method's failure when switching methods", async () => {
  await renderSignIn(["totp", "otp"], (path) => {
    if (path.endsWith("verify-backup-code")) {
      return new Response(null, { status: 500 });
    }
    throw new Error("Unexpected request");
  });
  await passwordStep();
  await userEvent.click(button("Use a backup code"));
  await userEvent.fill(code, "AbCdE-FgHiJ");
  await userEvent.click(button("Verify and sign in"));
  const failure = page.getByText("Something went wrong. Please try again.", { exact: true });
  await expect.element(failure).toBeVisible();
  await userEvent.click(button("Use authenticator"));
  await expect.element(code).toHaveAccessibleName(/^6-digit code/);
  await expect.element(code).toHaveValue("");
  await expect.element(failure).not.toBeInTheDocument();
});

it("shows the verified sign-in's result while the page opens, and retries only the navigation when it fails", async () => {
  const { router, fetch } = await renderSignIn(["totp"], () =>
    Response.json({ token: "secret-token", user: { id: ACCOUNT.id } }),
  );
  await passwordStep();
  const opening = Promise.withResolvers<never>();
  const navigate = vi.spyOn(router, "navigate").mockReturnValueOnce(opening.promise);
  await userEvent.fill(code, "012345");
  await userEvent.click(button("Verify and sign in"));
  // The result replaces the page's heading and the step, and offers no button while the page opens.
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
  ).toStrictEqual(["Password verified", "Code verified", "Opening your page…"]);
  expect(page.getByRole("main").getByRole("heading", { level: 2 }).elements()).toHaveLength(0);
  expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
  await expect.element(code).not.toBeInTheDocument();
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
  expect(fetch.mock.calls.filter(([url]) => getPath(url).endsWith("verify-totp"))).toHaveLength(1);
});

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}

it("leaves the fields without placeholders unless a demo build names its shared account", async () => {
  await renderSignIn([], () => Response.json({}));
  await expect.element(email).not.toHaveAttribute("placeholder");
  await expect.element(password).not.toHaveAttribute("placeholder");
});

it("names a demo build's shared account as the empty fields' placeholders", async () => {
  vi.stubEnv("VITE_DEMO_SIGN_IN_EMAIL", "demo@example.test");
  vi.stubEnv("VITE_DEMO_SIGN_IN_PASSWORD", "demo1234");
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  await renderSignIn([], () => Response.json({}));
  await expect.element(email).toHaveAttribute("placeholder", "demo@example.test");
  await expect.element(password).toHaveAttribute("placeholder", "demo1234");
});
