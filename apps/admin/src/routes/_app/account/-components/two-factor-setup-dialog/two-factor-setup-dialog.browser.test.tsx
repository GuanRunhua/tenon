import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { getTwoFactorStatusQueryOptions } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

import { TwoFactorSetupDialog } from "./two-factor-setup-dialog.tsx";

const openSetupDialog = createDialogOpener(TwoFactorSetupDialog);
const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Profile",
  email: "profile@example.test",
  lastSignInAt: "2026-10-14T00:00:00Z",
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const FACTOR_URI = "otpauth://totp/Tenon:profile@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Tenon";
const CODES = ["Code0-Mixed", "Code1-Mixed"];
let screen: Awaited<ReturnType<typeof render>> | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const password = page.getByLabelText("Current password", { exact: true });
const code = page.getByRole("textbox", { name: "6-digit code", exact: true });
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does. Native two-factor writes reach the test's answer, and each is recorded.
async function renderPage(answerNative: (path: string) => Response) {
  const i18n = createI18n();
  await i18n.loadNamespaces(["account"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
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
  const writes: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (path === "/api/rpc/account/getTwoFactorStatus") {
      return Response.json({
        json: { twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 },
      });
    }
    if (path === "/api/rpc/account/getSignInOptions") {
      return Response.json({ json: { canResetPassword: false, canUseEmailCode: true } });
    }
    if (path.startsWith("/api/auth/two-factor/")) {
      writes.push(path.slice("/api/auth/two-factor/".length));
      return answerNative(path);
    }
    return Response.json({ json: {} });
  });
  const queryClient = new QueryClient();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { writes, queryClient };
}

it("proves a code before handing over the backup codes in place of the form", async () => {
  const { writes } = await renderPage((path) =>
    path.endsWith("/enable")
      ? Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES })
      : Response.json({ token: "secret-native-token", user: { id: ACCOUNT.id } }),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  const opening = openSetupDialog({ mode: "enable", onAcknowledged: acknowledged });
  await expect
    .element(page.getByRole("heading", { level: 2 }))
    .toHaveTextContent("Turn on two-factor authentication");
  await expect.element(button("Continue")).toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(password, "secret-current-password");
  await userEvent.click(button("Continue"));
  await expect
    .poll(() => page.getByRole("heading", { level: 2 }).element().textContent)
    .toBe("Set up your authenticator");
  await expect.poll(() => document.activeElement?.textContent).toBe("Set up your authenticator");
  expect(password.query()).toBeNull();
  expect(document.body.textContent).toContain("JBSWY3DPEHPK3PXP");
  expect(document.body.textContent).not.toContain(CODES[0]);
  expect(acknowledged).not.toHaveBeenCalled();
  // A malformed code never reaches the native proof.
  await userEvent.click(button("Verify and turn on"), { force: true });
  await expect.poll(() => code.element().getAttribute("aria-invalid")).toBe("true");
  expect(writes).toStrictEqual(["enable"]);
  await userEvent.fill(code, "012345");
  await userEvent.click(button("Verify and turn on"), { force: true });
  await expect.poll(() => document.body.textContent).toContain(CODES[0]);
  expect(writes).toStrictEqual(["enable", "verify-totp"]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Two-factor authentication was turned on." }],
  ]);
  expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe(
    "Save your backup codes",
  );
  // The setup secret and every input go with the form.
  await expect.element(password).not.toBeInTheDocument();
  await expect.element(code).not.toBeInTheDocument();
  expect(page.getByRole("dialog").element().querySelector("input")).toBeNull();
  expect(document.body.textContent).not.toContain("JBSWY3DPEHPK3PXP");
  await expect.poll(() => document.activeElement).toBe(button("Copy codes").element());
  await userEvent.click(button("Done"), { force: true });
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("lands a wrong code on its field, then locks the proof with reload recovery after a lost response", async () => {
  let isLost = false;
  const { writes } = await renderPage((path) => {
    if (path.endsWith("/enable")) {
      return Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES });
    }
    if (isLost) {
      throw new TypeError("offline");
    }
    return Response.json({ code: "INVALID_CODE", message: "Private text" }, { status: 400 });
  });
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openSetupDialog({ mode: "enable", onAcknowledged: acknowledged });
  await expect.element(button("Continue")).toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(password, "secret-current-password");
  await userEvent.click(button("Continue"));
  await expect.poll(() => code.element()).toBeDefined();
  await userEvent.fill(code, "000000");
  await userEvent.click(button("Verify and turn on"), { force: true });
  await expect
    .poll(() => document.body.textContent)
    .toContain("That code is incorrect. Try the current code.");
  expect(code.element().getAttribute("aria-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(code.element());
  expect(document.body.textContent).toContain("JBSWY3DPEHPK3PXP");

  isLost = true;
  await userEvent.fill(code, "111111");
  await userEvent.click(button("Verify and turn on"), { force: true });
  await expect
    .poll(() => document.body.textContent)
    .toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    );
  expect(button("Reload page")).toBeDefined();
  await expect
    .poll(() => button("Verify and turn on").element().getAttribute("aria-disabled"))
    .toBe("true");
  expect(code.element().matches(":disabled")).toBe(true);
  await userEvent.click(button("Verify and turn on"), { force: true });
  expect(writes).toStrictEqual(["enable", "verify-totp", "verify-totp"]);
  expect(acknowledged).not.toHaveBeenCalled();
});

it("sends the email code on Continue, cools down Resend and re-reads eligibility at the proof", async () => {
  const { writes, queryClient } = await renderPage((path) =>
    path.endsWith("/enable")
      ? Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES })
      : Response.json({ status: true }),
  );
  setCachedAccount(queryClient, ACCOUNT);
  void openSetupDialog({ mode: "enable" });
  await expect.poll(() => button("Email code")).toBeDefined();
  await userEvent.click(button("Email code"), { force: true });
  expect(button("Email code").element().getAttribute("aria-pressed")).toBe("true");
  expect(button("Authenticator app").element().getAttribute("aria-pressed")).toBe("false");

  await expect.element(button("Continue")).toHaveAttribute("aria-disabled", "false");
  await userEvent.fill(password, "secret-current-password");
  let wallTime = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => wallTime);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  await userEvent.click(button("Continue"));
  await expect.poll(() => writes).toStrictEqual(["enable", "send-otp"]);
  await expect
    .poll(() => page.getByRole("heading", { level: 2 }).element().textContent)
    .toBe("Check your email");
  // The account is read live, so a new email shows without reopening.
  expect(document.body.textContent).toContain("Send codes to profile@example.test.");
  setCachedAccount(queryClient, { ...ACCOUNT, email: "new@example.test" });
  await expect.poll(() => document.body.textContent).toContain("Send codes to new@example.test.");
  await expect.poll(() => button("Resend code").element().matches(":disabled")).toBe(true);
  wallTime += 10_000;
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  await expect.element(button("Resend code")).toBeEnabled();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await userEvent.click(button("Resend code"), { force: true });
  await expect.poll(() => writes).toStrictEqual(["enable", "send-otp", "send-otp"]);
  await userEvent.fill(code, "012345");
  await expect.poll(() => button("Resend code").element().matches(":disabled")).toBe(true);

  wallTime += 10_000;
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  await expect.element(button("Resend code")).toBeEnabled();

  // Another tab turned the factor on: this stage stops writing without being reopened.
  queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
    twoFactorEnabled: true,
    hasAuthenticator: false,
    backupCodesRemaining: 10,
  });
  await expect.poll(() => document.body.textContent).toContain("Your security settings changed");
  expect(button("Verify and turn on").element().getAttribute("aria-disabled")).toBe("true");
  expect(button("Resend code").element().matches(":disabled")).toBe(true);
  await userEvent.click(button("Verify and turn on"), { force: true });
  expect(writes).toStrictEqual(["enable", "send-otp", "send-otp"]);
});

// Presentation must not alter the password or native cached-status eligibility.
it("shows paused status without a false status-changed conclusion or losing password eligibility", async () => {
  const { queryClient, writes } = await renderPage(() => Response.json({ status: true }));
  onlineManager.setOnline(false);
  void openSetupDialog({ mode: "enable" });
  const waiting = page.getByText("You're offline. Loading will continue when you're back online.", {
    exact: true,
  });
  await expect.element(waiting).toBeVisible();
  await expect
    .element(
      page.getByText(
        "Your security settings changed. Close this dialog and reopen it to continue.",
        { exact: true },
      ),
    )
    .not.toBeInTheDocument();
  const submit = page.getByRole("button", { name: "Continue", exact: true });
  await expect.element(submit).toHaveAttribute("aria-disabled", "true");
  await userEvent.fill(password, "retained-password");
  queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
    twoFactorEnabled: false,
    hasAuthenticator: false,
    backupCodesRemaining: 10,
  });
  await expect.element(submit).toHaveAttribute("aria-disabled", "false");
  await expect.element(waiting).toBeVisible();
  await expect.element(password).toHaveValue("retained-password");
  expect(writes).toHaveLength(0);
});
