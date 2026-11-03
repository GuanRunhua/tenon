// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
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
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does. Native two-factor writes reach the test's answer, and each is recorded.
async function mountPage(answerNative: (path: string) => Response) {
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
    if (path === "/api/rpc/account/signInOptions") {
      return Response.json({ json: { canResetPassword: false, canUseEmailCode: true } });
    }
    if (path.startsWith("/api/auth/two-factor/")) {
      writes.push(path.slice("/api/auth/two-factor/".length));
      return answerNative(path);
    }
    return Response.json({ json: {} });
  });
  const queryClient = new QueryClient();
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
  return { writes, queryClient };
}
function button(label: string) {
  const value = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
function codeInput() {
  const input = document.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]');
  if (!input) {
    throw new Error("Expected the code input");
  }
  return input;
}
async function fill(input: HTMLInputElement | null, value: string) {
  await act(async () => {
    if (input) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
// Save waits for the status read, as eligibility is read before every stage.
async function confirmPassword() {
  await vi.waitFor(() => expect(button("Continue").getAttribute("aria-disabled")).toBe("false"));
  await fill(
    document.querySelector<HTMLInputElement>('input[autocomplete="current-password"]'),
    "secret-current-password",
  );
  await act(async () => button("Continue").click());
}

it("proves a code before handing over the backup codes in place of the form", async () => {
  const { writes } = await mountPage((path) =>
    path.endsWith("/enable")
      ? Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES })
      : Response.json({ token: "secret-native-token", user: { id: ACCOUNT.id } }),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  let opening: ReturnType<typeof openSetupDialog> | undefined;
  await act(async () => {
    opening = openSetupDialog({ mode: "enable", onAcknowledged: acknowledged });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Turn on two-factor authentication");
  await confirmPassword();
  await vi.waitFor(() =>
    expect(document.querySelector("h2")?.textContent).toBe("Set up your authenticator"),
  );
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toBe("Set up your authenticator"),
  );
  expect(document.querySelector('input[autocomplete="current-password"]')).toBeNull();
  expect(document.body.textContent).toContain("JBSWY3DPEHPK3PXP");
  expect(document.body.textContent).not.toContain(CODES[0]);
  expect(acknowledged).not.toHaveBeenCalled();
  expect(codeInput().className).toContain("font-mono");
  // A malformed code never reaches the native proof.
  await act(async () => button("Verify and turn on").click());
  await vi.waitFor(() => expect(codeInput().getAttribute("aria-invalid")).toBe("true"));
  expect(writes).toStrictEqual(["enable"]);
  await fill(codeInput(), "012345");
  await act(async () => button("Verify and turn on").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain(CODES[0]));
  expect(writes).toStrictEqual(["enable", "verify-totp"]);
  expect(acknowledged.mock.calls).toStrictEqual([
    [{ message: "Two-factor authentication was turned on." }],
  ]);
  expect(document.querySelector("h2")?.textContent).toBe("Save your backup codes");
  // The setup secret and every input go with the form.
  expect(document.querySelector("input")).toBeNull();
  expect(document.body.textContent).not.toContain("JBSWY3DPEHPK3PXP");
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Copy codes")));
  await act(async () => button("Done").click());
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("lands a wrong code on its field, then locks the proof with reload recovery after a lost response", async () => {
  let isLost = false;
  const { writes } = await mountPage((path) => {
    if (path.endsWith("/enable")) {
      return Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES });
    }
    if (isLost) {
      throw new TypeError("offline");
    }
    return Response.json({ code: "INVALID_CODE", message: "Private text" }, { status: 400 });
  });
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openSetupDialog({ mode: "enable", onAcknowledged: acknowledged });
  });
  await confirmPassword();
  await vi.waitFor(() => expect(codeInput()).toBeDefined());
  await fill(codeInput(), "000000");
  await act(async () => button("Verify and turn on").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("That code is incorrect. Try the current code."),
  );
  expect(codeInput().getAttribute("aria-invalid")).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(codeInput()));
  expect(document.body.textContent).toContain("JBSWY3DPEHPK3PXP");

  isLost = true;
  await fill(codeInput(), "111111");
  await act(async () => button("Verify and turn on").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "We could not confirm the result. Reload the page, then check Recent activity before submitting again.",
    ),
  );
  expect(button("Reload page")).toBeDefined();
  await vi.waitFor(() =>
    expect(button("Verify and turn on").getAttribute("aria-disabled")).toBe("true"),
  );
  expect(codeInput().disabled).toBe(true);
  await act(async () => button("Verify and turn on").click());
  expect(writes).toStrictEqual(["enable", "verify-totp", "verify-totp"]);
  expect(acknowledged).not.toHaveBeenCalled();
});

it("sends the email code on Continue, cools down Resend and re-reads eligibility at the proof", async () => {
  const { writes, queryClient } = await mountPage((path) =>
    path.endsWith("/enable")
      ? Response.json({ method: "totp", totpURI: FACTOR_URI, backupCodes: CODES })
      : Response.json({ status: true }),
  );
  await act(async () => setCachedAccount(queryClient, ACCOUNT));
  await act(async () => {
    void openSetupDialog({ mode: "enable" });
  });
  await vi.waitFor(() => expect(button("Email code")).toBeDefined());
  await act(async () => button("Email code").click());
  expect(button("Email code").getAttribute("aria-pressed")).toBe("true");
  expect(button("Authenticator app").getAttribute("aria-pressed")).toBe("false");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  await confirmPassword();
  await vi.waitFor(() => expect(writes).toStrictEqual(["enable", "send-otp"]));
  await vi.waitFor(() =>
    expect(document.querySelector("h2")?.textContent).toBe("Check your email"),
  );
  // The account is read live, so a new email shows without reopening.
  expect(document.body.textContent).toContain("Send codes to profile@example.test.");
  await act(async () => setCachedAccount(queryClient, { ...ACCOUNT, email: "new@example.test" }));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Send codes to new@example.test."),
  );
  await vi.waitFor(() => expect(button("Resend code").disabled).toBe(true));
  await act(async () => vi.advanceTimersByTimeAsync(10_000));
  expect(button("Resend code").disabled).toBe(false);
  await act(async () => button("Resend code").click());
  await vi.waitFor(() => expect(writes).toStrictEqual(["enable", "send-otp", "send-otp"]));
  await fill(codeInput(), "012345");
  await vi.waitFor(() => expect(button("Resend code").disabled).toBe(true));
  await act(async () => vi.advanceTimersByTimeAsync(10_000));

  // Another tab turned the factor on: this stage stops writing without being reopened.
  await act(async () =>
    queryClient.setQueryData(getTwoFactorStatusQueryOptions().queryKey, {
      twoFactorEnabled: true,
      hasAuthenticator: false,
      backupCodesRemaining: 10,
    }),
  );
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Your security settings changed"),
  );
  expect(button("Verify and turn on").getAttribute("aria-disabled")).toBe("true");
  expect(button("Resend code").disabled).toBe(true);
  await act(async () => button("Verify and turn on").click());
  expect(writes).toStrictEqual(["enable", "send-otp", "send-otp"]);
});
