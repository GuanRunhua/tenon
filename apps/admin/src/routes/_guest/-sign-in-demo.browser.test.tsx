import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { ACCOUNT, button, email, getPath, renderSignIn, resetSignIn } from "#test/sign-in.tsx";

const password = page.getByLabelText(/^Password/);
const DEMO_EMAIL = "demo@example.test";
const DEMO_PASSWORD = "demo12345";

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("MODE", "demo");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await resetSignIn();
});

it("offers a direct demo sign-in with prefilled public credentials and no passkey prompt", async () => {
  const conditionalMediation = vi
    .spyOn(PublicKeyCredential, "isConditionalMediationAvailable")
    .mockResolvedValue(true);
  const { fetch, router } = await renderSignIn([], () => Response.json({}));
  const previous = fetch.getMockImplementation();
  let submitted: unknown;
  let signedIn = false;
  fetch.mockImplementation(async (url, options) => {
    const path = getPath(url);
    if (path === "/api/auth/sign-in/email") {
      if (typeof options?.body !== "string") {
        throw new Error("Expected native Auth JSON");
      }
      submitted = JSON.parse(options.body);
      signedIn = true;
      return Response.json({ token: "demo-session", user: { id: ACCOUNT.id } });
    }
    if (signedIn && path === "/api/rpc/account/me") {
      return Response.json({ json: { ...ACCOUNT, email: DEMO_EMAIL } });
    }
    return (await previous?.(url, options)) ?? Response.json({});
  });

  await expect.element(email).toHaveValue(DEMO_EMAIL);
  await expect.element(password).toHaveValue(DEMO_PASSWORD);
  await expect.element(email).toHaveAttribute("placeholder", DEMO_EMAIL);
  await expect.element(password).toHaveAttribute("placeholder", DEMO_PASSWORD);
  await expect.element(email).toHaveAttribute("autocomplete", "off");
  await expect.element(password).toHaveAttribute("autocomplete", "off");
  await expect.element(page.getByRole("button", { name: /passkey/i })).not.toBeInTheDocument();
  await expect.element(page.getByText(/use the prefilled demo account/i)).toBeVisible();
  await userEvent.click(button("Sign in"));
  await expect.poll(() => router.state.location.pathname).toBe("/");
  await expect.element(page.getByText("Demo", { exact: true })).toBeVisible();
  expect(submitted).toMatchObject({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
  expect(conditionalMediation).not.toHaveBeenCalled();
});

it("keeps the public hints on cleared fields and refuses a valid reset request locally", async () => {
  const { fetch } = await renderSignIn([], () => Response.json({}));
  await userEvent.fill(email, "");
  await userEvent.fill(password, "");
  await expect.element(email).toHaveValue("");
  await expect.element(password).toHaveValue("");
  await expect.element(email).toHaveAttribute("placeholder", DEMO_EMAIL);
  await expect.element(password).toHaveAttribute("placeholder", DEMO_PASSWORD);

  await userEvent.click(page.getByRole("link", { name: "Forgot password?" }));
  await expect.element(email).toBeVisible();
  await userEvent.fill(email, "unsent@example.test");
  await userEvent.click(page.getByRole("button", { name: /send reset/i }));
  await expect.element(page.getByText("Changes can’t be saved in this demo.")).toBeVisible();
  await expect.element(email).toHaveValue("unsent@example.test");
  expect(fetch.mock.calls.some(([url]) => getPath(url).startsWith("/api/auth/"))).toBe(false);
});
