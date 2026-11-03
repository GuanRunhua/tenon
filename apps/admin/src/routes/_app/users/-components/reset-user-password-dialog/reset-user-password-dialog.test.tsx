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
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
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
};
const RESET_PATH = "/api/rpc/user/resetPassword";
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Real API hooks cross the mocked HTTP boundary; the opener hosts the dialog as the signed-in layout
// does.
async function mountPage(answerReset: () => Response | Promise<Response>) {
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
      createRoute({ getParentRoute: () => rootRoute, path: "/users", component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });
  await router.load();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === RESET_PATH) {
      return answerReset();
    }
    return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <I18nextProvider i18n={i18n}>
            <RouterProvider router={router} />
          </I18nextProvider>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
  return { i18n, request };
}
function button(label: string) {
  const value = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
function passwordInput() {
  const input = document.querySelector<HTMLInputElement>('input[autocomplete="new-password"]');
  if (!input) {
    throw new Error("Expected the initial password input");
  }
  return input;
}
async function fillPassword(value: string) {
  const input = passwordInput();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("saves through a pale red action, acknowledges the real write and hands over the credentials", async () => {
  const { request } = await mountPage(() => Response.json({ json: { userId: USER.id } }));
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  let opening: ReturnType<typeof openResetDialog> | undefined;
  await act(async () => {
    opening = openResetDialog({ user: USER, onAcknowledged: acknowledged });
  });
  expect(document.querySelector("h2")?.textContent).toBe("Reset Alex's sign-in methods");
  expect(document.querySelector("[role=dialog]")?.textContent).toContain(USER.email);
  // Generate fills the input and reveals what it wrote.
  expect(passwordInput().type).toBe("password");
  await act(async () => button("Generate").click());
  const password = passwordInput().value;
  expect(password).not.toBe("");
  expect(passwordInput().type).toBe("text");
  expect(button("Hide password")).toBeDefined();
  await act(async () => button("Hide password").click());
  expect(passwordInput().type).toBe("password");

  const save = button("Reset sign-in methods");
  expect(save.className).toContain("bg-destructive/10");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Send a setup email"));
  await act(async () => document.querySelector<HTMLElement>('[role="checkbox"]')?.click());
  await act(async () => save.click());

  // Title and body change together, and only the real write acknowledges.
  await vi.waitFor(() =>
    expect(document.querySelector("h2")?.textContent).toBe("Sign-in methods reset"),
  );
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
    sendSetupEmail: true,
  });
  expect(document.querySelector("input")).toBeNull();
  expect(document.body.textContent).toContain("A setup email is on its way to alex@example.test");
  // Copy is primary and focused; the footer holds only an outline Done.
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Copy sign-in details")));
  expect(button("Copy sign-in details").className).toContain("bg-primary");
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Done",
  ]);
  expect(button("Done").className).toContain("border-border");
  await act(async () => button("Done").click());
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await expect(opening).resolves.toMatchObject({ reason: "closed" });
});

it("holds Generate while saving, then keeps the form with its field error and acknowledges nothing", async () => {
  const answer = Promise.withResolvers<Response>();
  await mountPage(() => answer.promise);
  const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openResetDialog({ user: USER, onAcknowledged: acknowledged });
  });
  await fillPassword("AbcD2345EfgH6789");
  await act(async () => button("Reset sign-in methods").click());
  // The pending lock reaches Generate, so it cannot rewrite the read-only input.
  expect(passwordInput().readOnly).toBe(true);
  await act(async () => button("Generate").click());
  expect(passwordInput().value).toBe("AbcD2345EfgH6789");
  expect(passwordInput().type).toBe("password");
  await act(async () =>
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
    ),
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain("Check this field."));
  expect(passwordInput().getAttribute("aria-invalid")).toBe("true");
  expect(passwordInput().value).toBe("AbcD2345EfgH6789");
  await vi.waitFor(() => expect(document.activeElement).toBe(passwordInput()));
  expect(acknowledged).not.toHaveBeenCalled();
  expect(document.querySelector("h2")?.textContent).toBe("Reset Alex's sign-in methods");
  expect(document.querySelector('[data-slot="overlay-form-result"]')).toBeNull();
});

it("lists the consequences in both languages and never offers setup email to a disabled target", async () => {
  const { i18n } = await mountPage(() => Response.json({ json: { userId: USER.id } }));
  await act(async () => {
    void openResetDialog({ user: { ...USER, status: "disabled" } });
  });
  // The notice is a warning, and its list keeps one row per consequence.
  const notice = document.querySelector("[role=dialog] [aria-live] p");
  expect(notice?.querySelector("svg.text-warning")).not.toBeNull();
  expect(
    [...(notice?.querySelectorAll(".list-item") ?? [])].map((item) => item.textContent),
  ).toEqual([
    "Their password is replaced with an initial password, which they must change at next sign-in",
    "Two-factor authentication and backup codes are cleared",
    "Their passkeys are removed",
    "Every device is signed out immediately",
  ]);
  expect(notice?.textContent).toContain("After resetting Alex's sign-in:");
  await vi.waitFor(() => expect(document.querySelector("[role=checkbox]")).toBeNull());
  expect(document.body.textContent).not.toContain("Send a setup email");
  await act(async () => i18n.changeLanguage("zh-CN"));
  const chinese = document.querySelector("[role=dialog] [aria-live] p");
  expect(chinese?.textContent).toContain("重设 Alex 的登录方式后：");
  expect(
    [...(chinese?.querySelectorAll(".list-item") ?? [])].map((item) => item.textContent),
  ).toEqual([
    "密码替换为初始密码，下次登录时必须设置新密码",
    "两步验证和备用码被清除",
    "通行密钥被删除",
    "所有设备立即登出",
  ]);
});
