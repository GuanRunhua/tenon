import { afterEach, beforeEach, expect, it } from "vite-plus/test";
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

// Native Auth sends JSON text; assert the transport representation before inspecting it.
function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") {
    throw new Error("Expected native JSON body");
  }
  return JSON.parse(body);
}
