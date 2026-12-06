import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, onTestFinished, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import type { User } from "@tenon/contracts";
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { ResetUserPasswordDialog } from "./reset-user-password-dialog.tsx";

const openResetDialog = createDialogOpener(ResetUserPasswordDialog);
const USER: User = {
  id: "019a17e4-3c4b-7000-8000-000000000002",
  name: "Alex",
  email: "alex@example.test",
  status: "active",
  isSuperAdmin: false,
  twoFactorEnabled: true,
  roles: [],
  lastSignInAt: null,
  createdAt: "2026-10-07T00:00:00Z",
  version: 0,
};
const RESET_PATH = "/api/rpc/user/resetPassword";
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;

afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does.
async function renderPage(answerReset: () => Response | Promise<Response>) {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces(["user"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/system/users",
        component: () => null,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/system/users"] }),
  });
  await router.load();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === RESET_PATH) {
      return answerReset();
    }
    return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
  });
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  screen = await render(
    <StrictMode>
      <QueryClientProvider client={cache}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  return { i18n, request };
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
const passwordInput = page.getByLabelText("Initial password", { exact: true });

it("saves, acknowledges the real write and hands over the credentials", async () => {
  const { request } = await renderPage(() =>
    Response.json({ json: { userId: USER.id, passwordResetEmailStatus: "sent" } }),
  );
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  const opening = openResetDialog({ user: USER, onAcknowledged: acknowledged });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("heading", { level: 2 }).query()?.textContent).toBe(
    "Reset Alex's sign-in methods",
  );
  expect(page.getByRole("dialog").query()?.textContent).toContain(USER.email);
  const input = passwordInput.element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected password input");
  }
  // Generate fills the input and reveals what it wrote.
  expect(input.type).toBe("password");
  await userEvent.click(button("Generate"), { force: true });
  const password = input.value;
  expect(password).not.toBe("");
  expect(input.type).toBe("text");
  expect(button("Hide password")).toBeDefined();
  await userEvent.click(button("Hide password"));
  expect(input.type).toBe("password");

  const save = button("Reset sign-in methods");
  await expect.poll(() => document.body.textContent).toContain("Send a password reset email");
  await userEvent.click(page.getByRole("checkbox", { name: /^Send a password reset email/ }));
  await userEvent.click(save);

  // Title and body change together, and only the real write acknowledges.
  await expect
    .poll(() => page.getByRole("heading", { level: 2 }).query()?.textContent)
    .toBe("Sign-in methods reset");
  expect(acknowledged).toHaveBeenCalledOnce();
  expect(acknowledged.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(acknowledged.mock.calls[0]?.[0].message).toBeDefined();
  const body = request.mock.calls.find(([url]) => url === RESET_PATH)?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized reset input");
  }
  expect(JSON.parse(body).json).toStrictEqual({
    userId: USER.id,
    newPassword: password,
    isPasswordResetEmailRequested: true,
  });
  expect(page.getByRole("textbox").query()).toBeNull();
  expect(passwordInput.query()).toBeNull();
  expect(page.getByRole("checkbox").query()).toBeNull();
  expect(document.body.textContent).toContain(
    "A password reset email was sent to alex@example.test",
  );
  // Copy is focused; the footer holds only Done.
  await expect.poll(() => document.activeElement).toBe(button("Copy sign-in details").element());
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Done",
  ]);
  await userEvent.click(button("Done"));
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("holds Generate while saving, then keeps the form with its field error and acknowledges nothing", async () => {
  const answer = Promise.withResolvers<Response>();
  await renderPage(() => answer.promise);
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openResetDialog({ user: USER, onAcknowledged: acknowledged });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  const input = passwordInput.element();
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Expected password input");
  }
  await userEvent.click(button("Reset sign-in methods"));
  // The pending lock reaches Generate, so it cannot rewrite the read-only input.
  expect(input.readOnly).toBe(true);
  await userEvent.click(button("Generate"), { force: true });
  expect(input.value).toBe("AbcD2345EfgH6789");
  expect(input.type).toBe("password");
  answer.resolve(
    Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: TENON_ERRORS.BAD_REQUEST.message,
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: {
                issues: [{ path: ["newPassword"], code: VALIDATION_RULES.INVALID_VALUE.code }],
              },
            },
          },
        },
      },
      { status: 400 },
    ),
  );
  await expect.poll(() => document.body.textContent).toContain("Check this field.");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.value).toBe("AbcD2345EfgH6789");
  expect(input.type).toBe("password");
  await expect.poll(() => document.activeElement).toBe(input);
  expect(acknowledged).not.toHaveBeenCalled();
  expect(page.getByRole("heading", { level: 2 }).query()?.textContent).toBe(
    "Reset Alex's sign-in methods",
  );
  expect(document.querySelector('[data-slot="overlay-form-result"]')).toBeNull();
});

it("lists the consequences in both languages and never offers password reset email to a disabled target", async () => {
  const { i18n } = await renderPage(() => Response.json({ json: { userId: USER.id } }));
  void openResetDialog({ user: { ...USER, status: "disabled" } });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  // The notice's list keeps one row per consequence.
  const notice = document.querySelector('[role=dialog] [data-slot="alert"]');
  expect([...(notice?.querySelectorAll("li") ?? [])].map((item) => item.textContent)).toEqual([
    "Their password is replaced with an initial password, which they must change at next sign-in",
    "Two-factor authentication and backup codes are cleared",
    "Their passkeys are removed",
    "Every device is signed out immediately",
  ]);
  expect(notice?.textContent).toContain("After resetting Alex's sign-in:");
  // The choice would appear only once sign-in options load, so wait for them before its absence.
  await expect
    .poll(() =>
      cache
        ?.getQueryCache()
        .getAll()
        .map((query) => query.state.status),
    )
    .toStrictEqual(["success"]);
  await userEvent.hover(page.getByRole("heading", { level: 2 }));
  expect(page.getByRole("checkbox").query()).toBeNull();
  expect(document.body.textContent).not.toContain("Send a password reset email");
  await i18n.changeLanguage("zh-CN");
  await expect.element(page.getByRole("heading", { level: 2 })).toMatchTextContent("重设");
  expect(page.getByRole("checkbox").query()).toBeNull();
  const chinese = document.querySelector('[role=dialog] [data-slot="alert"]');
  expect(chinese?.textContent).toContain("重设 Alex 的登录方式后：");
  expect([...(chinese?.querySelectorAll("li") ?? [])].map((item) => item.textContent)).toEqual([
    "密码替换为初始密码，下次登录时必须设置新密码",
    "两步验证和备用码被清除",
    "通行密钥被删除",
    "所有设备立即登出",
  ]);
});

it.each([true, false])(
  "says the email service is slow after 9 seconds only when the reset sends the email (sends: %s)",
  async (sendsEmail) => {
    const answer = Promise.withResolvers<Response>();
    await renderPage(() => answer.promise);
    void openResetDialog({ user: USER });
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
    await expect.element(page.getByRole("checkbox")).toBeVisible();
    if (sendsEmail) {
      await userEvent.click(page.getByRole("checkbox"));
    }
    const slow = page.getByText("The email service is responding slowly. Retrying…");
    const finishReset = () => answer.resolve(Response.json({ json: { userId: USER.id } }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // A request left pending, even by a failed run, keeps Query's mutation cleanup timer cycling
    // into the next test's fake clock.
    onTestFinished(() => {
      vi.useRealTimers();
      finishReset();
    });
    await userEvent.click(button("Reset sign-in methods"));
    await vi.advanceTimersByTimeAsync(9_000);
    vi.useRealTimers();
    // One input round trip lets a hint the clock released commit before it is read.
    await userEvent.hover(page.getByRole("heading", { level: 2 }));
    expect(slow.query() !== null).toBe(sendsEmail);
    finishReset();
    await expect
      .element(page.getByRole("heading", { level: 2 }))
      .toMatchTextContent("Sign-in methods reset");
    expect(slow.query()).toBeNull();
  },
);

it("drops the email option when email delivery is unavailable and resets without it", async () => {
  const answerReset = vi
    .fn<() => Response>()
    .mockReturnValueOnce(
      Response.json(
        {
          json: {
            defined: true,
            code: "EMAIL_UNAVAILABLE",
            message: TENON_ERRORS.EMAIL_UNAVAILABLE.message,
            data: { tenon: TENON_ERRORS.EMAIL_UNAVAILABLE },
          },
        },
        { status: 409 },
      ),
    )
    .mockImplementation(() => Response.json({ json: { userId: USER.id } }));
  const { request } = await renderPage(answerReset);
  void openResetDialog({ user: USER });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  const emailOption = page.getByRole("checkbox", { name: /^Send a password reset email/ });
  await userEvent.click(emailOption);
  await userEvent.click(button("Reset sign-in methods"));
  await expect
    .element(page.getByRole("dialog"))
    .toMatchTextContent("Email delivery is not configured.");
  await expect.element(emailOption).not.toBeInTheDocument();
  await userEvent.click(button("Reset sign-in methods"));
  await expect
    .element(page.getByRole("heading", { level: 2 }))
    .toMatchTextContent("Sign-in methods reset");
  // Each reset request names whether it asks for the email.
  const emailRequests = request.mock.calls
    .filter(([url]) => url === RESET_PATH)
    .map(([, init]) => {
      const body = init?.body;
      return JSON.parse(typeof body === "string" ? body : "null").json
        .isPasswordResetEmailRequested;
    });
  expect(emailRequests).toStrictEqual([true, false]);
});

it("keeps the email option when the user's state refuses the reset", async () => {
  const answerReset = vi.fn<() => Response>(() =>
    Response.json(
      {
        json: {
          defined: true,
          code: "USER_STATE_CONFLICT",
          message: TENON_ERRORS.USER_STATE_CONFLICT.message,
          data: { tenon: TENON_ERRORS.USER_STATE_CONFLICT },
        },
      },
      { status: 409 },
    ),
  );
  await renderPage(answerReset);
  void openResetDialog({ user: USER });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  const emailOption = page.getByRole("checkbox", { name: /^Send a password reset email/ });
  await userEvent.click(emailOption);
  await userEvent.click(button("Reset sign-in methods"));
  await expect
    .element(page.getByRole("dialog"))
    .toMatchTextContent("The user's current state does not allow this operation.");
  await expect.element(emailOption).toBeChecked();
});

it("keeps the reset credential and reports a failed requested email in both languages", async () => {
  const answer = Promise.withResolvers<Response>();
  const { i18n } = await renderPage(() => answer.promise);
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  void openResetDialog({ user: USER, onAcknowledged: acknowledged });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.fill(passwordInput, "AbcD2345EfgH6789");
  await expect.element(page.getByRole("checkbox")).toBeVisible();
  await userEvent.click(page.getByRole("checkbox"));
  await userEvent.click(button("Reset sign-in methods"));
  await expect.element(button("Reset sign-in methods")).toHaveAttribute("aria-busy", "true");
  expect(acknowledged).not.toHaveBeenCalled();
  answer.resolve(Response.json({ json: { userId: USER.id, passwordResetEmailStatus: "failed" } }));
  await expect
    .element(page.getByRole("heading", { level: 2 }))
    .toMatchTextContent("Sign-in methods reset");
  expect(acknowledged).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
  await expect
    .element(page.getByText(i18n.t("user:passwordResetEmail.failed", { email: USER.email })))
    .toBeVisible();
  expect(document.body.textContent).not.toContain(
    i18n.t("user:passwordResetEmail.sent", { email: USER.email }),
  );
  await i18n.changeLanguage("zh-CN");
  await expect
    .element(page.getByText(i18n.t("user:passwordResetEmail.failed", { email: USER.email })))
    .toBeVisible();
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
});
