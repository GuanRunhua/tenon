// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import {
  applyAccountAppearance,
  beginAppearanceChange,
  previewAppearance,
  finishAppearanceChange,
} from "#/lib/instances/appearance.instance.ts";
import { getThemePresetPatch } from "#/lib/utils/appearance-patch.util.ts";
import { ResetUserPasswordDialog } from "#/routes/_app/users/-components/reset-user-password-dialog/reset-user-password-dialog.tsx";
import { TENON_ERRORS } from "@tenon/exceptions";

import { CreateUserDialog } from "./create-user-dialog.tsx";

const actor = { isSuperAdmin: false };
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  cache?.clear();
  applyAccountAppearance(null);
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Real API hooks cross the mocked HTTP boundary; fields and credential rendering stay real.
// Dialogs render inside the signed-in layout route, as the application's dialog provider does.
async function mountDialogs(isSuperAdmin = false) {
  actor.isSuperAdmin = isSuperAdmin;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const i18n = createI18n();
  await i18n.loadNamespaces(["user", "role"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({ me: actor }),
    component: () => <NiceModal.Provider />,
  });
  const users = createRoute({ getParentRoute: () => app, path: "users" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([users])]),
    history: createMemoryHistory({ initialEntries: ["/users"] }),
  });
  await router.load();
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
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    Response.json({
      json:
        url === "/api/rpc/account/signInOptions"
          ? { canResetPassword: true, canUseEmailCode: true }
          : { userId: "019a17e4-3c4b-7000-8000-000000000002" },
    }),
  );
  return { i18n };
}
function button(label: string) {
  const value = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label,
  );
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
async function fill(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector);
  if (!input) {
    throw new Error(`Expected ${selector}`);
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
it("creates through contract fields and keeps the acknowledged credential slip until Done", async () => {
  await mountDialogs();
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onAcknowledged: acknowledge, onViewDeleted() {} });
  });
  await fill('input[autocomplete="off"]', "New Person");
  await fill('input[type="email"]', "new@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("User created"));
  expect(document.body.textContent).toContain("AbcD 2345 EfgH 6789");
  expect(acknowledge).toHaveBeenCalledOnce();
  await act(async () => button("Done").click());
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(document.body.textContent).not.toContain("AbcD");
});
it("never offers setup email for a disabled password-reset target", async () => {
  await mountDialogs();
  await act(async () => {
    void NiceModal.show(ResetUserPasswordDialog, {
      user: {
        id: "019a17e4-3c4b-7000-8000-000000000002",
        name: "Disabled",
        email: "disabled@example.test",
        status: "disabled",
        isSuperAdmin: false,
        roles: [],
        lastSignInAt: null,
        twoFactorEnabled: false,
        createdAt: "2026-10-07T00:00:00Z",
      },
    });
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("Reset Disabled's sign-in methods"),
  );
  expect(document.body.textContent).not.toContain("Send a setup email");
});

it("explains the complete sign-in reset in both languages before replacing credentials", async () => {
  const { i18n } = await mountDialogs();
  await act(async () => {
    void NiceModal.show(ResetUserPasswordDialog, {
      user: {
        id: "019a17e4-3c4b-7000-8000-000000000002",
        name: "Alex",
        email: "alex@example.test",
        status: "active",
        isSuperAdmin: false,
        twoFactorEnabled: true,
        roles: [],
        lastSignInAt: null,
        createdAt: "2026-10-07T00:00:00Z",
      },
    });
  });
  const english = document.querySelector('[role="dialog"]')?.textContent;
  expect(english).toContain("Reset Alex's sign-in methods");
  expect(english).toContain("initial password");
  expect(english).toContain("two-factor authentication and backup codes");
  expect(english).toContain("removes their passkeys");
  expect(english).toContain("signs out every device");
  expect(english).toContain("must set a new password");
  await act(async () => i18n.changeLanguage("zh-CN"));
  const chinese = document.querySelector('[role="dialog"]')?.textContent;
  expect(chinese).toContain("重设 Alex 的登录方式");
  expect(chinese).toContain("初始密码");
  expect(chinese).toContain("两步验证和备用码");
  expect(chinese).toContain("删除其通行密钥");
  expect(chinese).toContain("登出所有设备");
  expect(chinese).toContain("必须设置新密码");
});

it("keeps deleted-email recovery module-owned with its email and row identity", async () => {
  await mountDialogs();
  const onViewDeleted = vi.fn<(email: string, userId: string) => void>();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    url === "/api/rpc/user/create"
      ? Response.json(
          {
            json: {
              defined: true,
              code: "EMAIL_BELONGS_TO_DELETED_USER",
              message: "Deleted account",
              data: {
                tenon: {
                  ...TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
                  data: { userId: "019a17e4-3c4b-7000-8000-000000000002" },
                },
              },
            },
          },
          { status: 409 },
        )
      : Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
  );
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onViewDeleted });
  });
  await fill('input[autocomplete="off"]', "New Person");
  await fill('input[type="email"]', "deleted@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("View and restore"));
  await act(async () => button("View and restore").click());
  expect(onViewDeleted).toHaveBeenCalledWith(
    "deleted@example.test",
    "019a17e4-3c4b-7000-8000-000000000002",
  );
});

it.each(["create", "reset"] as const)(
  "keeps an unmounted %s transport alive with only sanitized Query state",
  async (kind) => {
    await mountDialogs();
    const pending = Promise.withResolvers<Response>();
    const path = kind === "create" ? "/api/rpc/user/create" : "/api/rpc/user/resetPassword";
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((url) =>
        url === path
          ? pending.promise
          : Promise.resolve(
              Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
            ),
      );
    const acknowledged = vi.fn<(value: TableAcknowledgement) => void>();
    await act(async () => {
      if (kind === "create") {
        void NiceModal.show(CreateUserDialog, { onAcknowledged: acknowledged, onViewDeleted() {} });
      } else {
        void NiceModal.show(ResetUserPasswordDialog, {
          onAcknowledged: acknowledged,
          user: {
            id: "019a17e4-3c4b-7000-8000-000000000002",
            name: "Person",
            email: "person@example.test",
            status: "active",
            isSuperAdmin: false,
            roles: [],
            lastSignInAt: null,
            twoFactorEnabled: false,
            createdAt: "2026-10-07T00:00:00Z",
          },
        });
      }
    });
    if (kind === "create") {
      await fill('input[autocomplete="off"]', "New Person");
      await fill('input[type="email"]', "new@example.test");
    }
    await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
    await act(async () =>
      button(kind === "create" ? "Create user" : "Reset sign-in methods").click(),
    );
    await vi.waitFor(() =>
      expect(request.mock.calls.filter(([url]) => url === path)).toHaveLength(1),
    );
    const signal = request.mock.calls.find(([url]) => url === path)?.[1]?.signal;
    const mutation = cache?.getMutationCache().getAll()[0];
    expect(mutation?.state.variables).toBeInstanceOf(Promise);
    expect(JSON.stringify(mutation?.state)).not.toContain("AbcD2345EfgH6789");
    await act(async () => root?.unmount());
    root = undefined;
    expect(signal?.aborted).not.toBe(true);
    await act(async () =>
      pending.resolve(Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } })),
    );
    await vi.waitFor(() => expect(mutation?.state.status).toBe("success"));
    expect(mutation?.state.data).toStrictEqual({ userId: "019a17e4-3c4b-7000-8000-000000000002" });
    expect(acknowledged).not.toHaveBeenCalled();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).not.toContain("AbcD");
  },
);

const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
it.each(["roles", "email"] as const)(
  "retries a rejected %s stage without repeating known creation or acknowledged assignment",
  async (stage) => {
    await mountDialogs(true);
    let hasFailed = false;
    const calls: string[] = [];
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, _options) => {
      const path = requestPath(url);
      calls.push(path);
      if (path.endsWith("signInOptions")) {
        return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
      }
      if (path.endsWith("role/list")) {
        return Response.json({
          json: {
            items: [
              {
                id: ROLE_ID,
                key: "editors",
                name: { en: "Editors" },
                status: "active",
                permissions: [],
                memberCount: 0,
                createdAt: "2026-10-01T00:00:00Z",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 1,
              pageCount: 1,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        });
      }
      const failing = stage === "roles" ? "user/setRoles" : "user/sendSetupEmail";
      if (path.endsWith(failing) && !hasFailed) {
        hasFailed = true;
        return Response.json(
          {
            json: {
              defined: true,
              code: "USER_STATE_CONFLICT",
              message: "Conflict",
              data: { tenon: TENON_ERRORS.USER_STATE_CONFLICT },
            },
          },
          { status: 409 },
        );
      }
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
    });
    const acknowledge = vi.fn<() => void>();
    await act(async () => {
      void NiceModal.show(CreateUserDialog, { onViewDeleted() {}, onAcknowledged: acknowledge });
    });
    await fill('input[autocomplete="off"]', "New Person");
    await fill('input[type="email"]', "new@example.test");
    await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-label="Editors (editors)"]')).not.toBeNull(),
    );
    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Editors (editors)"]')?.click(),
    );
    const mail = Array.from(document.querySelectorAll<HTMLElement>('[role="checkbox"]')).find(
      (element) => element.closest("label")?.textContent?.includes("Send a setup email"),
    );
    if (!mail) {
      throw new Error("Expected mail selection");
    }
    await act(async () => mail.click());
    await act(async () => button("Create user").click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("Retry remaining steps"));
    expect(acknowledge).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLInputElement>('input[type="email"]')?.disabled).toBe(true);
    expect(calls.filter((path) => path.endsWith("sendSetupEmail"))).toHaveLength(
      stage === "roles" ? 0 : 1,
    );
    expect(
      document.querySelector('[aria-label="Editors (editors)"]')?.getAttribute("aria-disabled") ===
        "true",
    ).toBe(stage === "email");
    const createBody = request.mock.calls.find(([url]) =>
      requestPath(url).endsWith("user/create"),
    )?.[1]?.body;
    if (typeof createBody !== "string") {
      throw new Error("Expected serialized creation input");
    }
    expect(JSON.parse(createBody).json).toStrictEqual({
      name: "New Person",
      email: "new@example.test",
      password: "AbcD2345EfgH6789",
    });
    await act(async () => button("Retry remaining steps").click());
    await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
    expect(calls.filter((path) => path.endsWith("user/create"))).toHaveLength(1);
    expect(calls.filter((path) => path.endsWith("user/setRoles"))).toHaveLength(
      stage === "roles" ? 2 : 1,
    );
    expect(calls.filter((path) => path.endsWith("user/sendSetupEmail"))).toHaveLength(
      stage === "email" ? 2 : 1,
    );
    expect(
      JSON.stringify(
        cache
          ?.getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ),
    ).not.toContain("AbcD2345EfgH6789");
    request.mockRestore();
  },
);

it.each(["roles", "email"] as const)(
  "retiring the dialog while %s is pending starts no later stage and never acknowledges",
  async (stage) => {
    await mountDialogs(true);
    const pending = Promise.withResolvers<Response>();
    const calls: string[] = [];
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const path = requestPath(url);
      calls.push(path);
      if (path.endsWith("signInOptions")) {
        return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
      }
      if (path.endsWith("role/list")) {
        return Response.json({
          json: {
            items: [
              {
                id: ROLE_ID,
                key: "editors",
                name: { en: "Editors" },
                status: "active",
                permissions: [],
                memberCount: 0,
                createdAt: "2026-10-01T00:00:00Z",
              },
            ],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 1,
              pageCount: 1,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          },
        });
      }
      if (path.endsWith(stage === "roles" ? "user/setRoles" : "user/sendSetupEmail")) {
        return pending.promise;
      }
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
    });
    const acknowledge = vi.fn<() => void>();
    await act(async () => {
      void NiceModal.show(CreateUserDialog, { onViewDeleted() {}, onAcknowledged: acknowledge });
    });
    await fill('input[autocomplete="off"]', "New Person");
    await fill('input[type="email"]', "new@example.test");
    await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-label="Editors (editors)"]')).not.toBeNull(),
    );
    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Editors (editors)"]')?.click(),
    );
    const mail = Array.from(document.querySelectorAll<HTMLElement>('[role="checkbox"]')).find(
      (element) => element.closest("label")?.textContent?.includes("Send a setup email"),
    );
    if (!mail) {
      throw new Error("Expected mail choice");
    }
    await act(async () => mail.click());
    await act(async () => button("Create user").click());
    await vi.waitFor(() =>
      expect(
        calls.filter((path) =>
          path.endsWith(stage === "roles" ? "user/setRoles" : "user/sendSetupEmail"),
        ),
      ).toHaveLength(1),
    );
    const mutation = cache
      ?.getMutationCache()
      .getAll()
      .find((item) => item.state.status === "pending");
    await act(async () => root?.unmount());
    root = undefined;
    await act(async () =>
      pending.resolve(Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } })),
    );
    await vi.waitFor(() => expect(mutation?.state.status).toBe("success"));
    expect(acknowledge).not.toHaveBeenCalled();
    expect(calls.filter((path) => path.endsWith("user/sendSetupEmail"))).toHaveLength(
      stage === "roles" ? 0 : 1,
    );
    expect(
      JSON.stringify(
        cache
          ?.getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ),
    ).not.toContain("AbcD2345EfgH6789");
    request.mockRestore();
  },
);
it("can explicitly finish without an unavailable email and cannot create twice synchronously", async () => {
  await mountDialogs();
  let sends = 0;
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = requestPath(url);
    calls.push(path);
    if (path.endsWith("signInOptions")) {
      return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
    }
    if (path.endsWith("sendSetupEmail")) {
      sends++;
      return Response.json(
        {
          json: {
            defined: true,
            code: "SETUP_EMAIL_UNAVAILABLE",
            message: "Unavailable",
            data: { tenon: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE },
          },
        },
        { status: 409 },
      );
    }
    return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000002" } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onViewDeleted() {}, onAcknowledged: acknowledge });
  });
  await fill('input[autocomplete="off"]', "New Person");
  await fill('input[type="email"]', "new@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  const mail = Array.from(document.querySelectorAll<HTMLElement>('[role="checkbox"]')).find(
    (element) => element.closest("label")?.textContent?.includes("Send a setup email"),
  );
  if (!mail) {
    throw new Error("Expected mail choice");
  }
  await act(async () => mail.click());
  await act(async () => {
    button("Create user").click();
    button("Create user").click();
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Continue without email"));
  expect(acknowledge).not.toHaveBeenCalled();
  expect(document.body.textContent).not.toContain("Role assignment confirmed.");
  await act(async () => button("Continue without email").click());
  await act(async () => button("Retry remaining steps").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(calls.filter((path) => path.endsWith("user/create"))).toHaveLength(1);
  expect(calls.filter((path) => path.endsWith("role/list"))).toHaveLength(0);
  expect(calls.filter((path) => path.endsWith("setRoles"))).toHaveLength(0);
  expect(sends).toBe(1);
  expect(document.body.textContent).not.toContain("is on its way");
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}

it("keeps a mounted dirty form, its server error and focused input through theme and radius changes", async () => {
  await mountDialogs();
  applyAccountAppearance({
    id: "theme-owner",
    isPasswordSetupRequired: false,
    preferences: DEFAULT_APPEARANCE,
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    url === "/api/rpc/user/create"
      ? Response.json(
          {
            json: {
              defined: true,
              code: "EMAIL_BELONGS_TO_DELETED_USER",
              message: "Deleted account",
              data: {
                tenon: {
                  ...TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER,
                  data: { userId: "019a17e4-3c4b-7000-8000-000000000002" },
                },
              },
            },
          },
          { status: 409 },
        )
      : Response.json({ json: { canResetPassword: true, canUseEmailCode: true } }),
  );
  await act(async () => {
    void NiceModal.show(CreateUserDialog, { onViewDeleted() {} });
  });
  await fill('input[autocomplete="off"]', "Retained draft");
  await fill('input[type="email"]', "deleted@example.test");
  await fill('input[autocomplete="new-password"]', "AbcD2345EfgH6789");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("View and restore"));
  const input = document.querySelector<HTMLInputElement>('input[type="email"]');
  if (!input) {
    throw new Error("Expected real email field");
  }
  await act(async () => input.focus());
  const dialog = document.querySelector('[role="dialog"]');
  const previousError = document.body.textContent;
  const operation = beginAppearanceChange();
  if (!operation) {
    throw new Error("Expected appearance operation");
  }
  await act(async () => {
    previewAppearance(operation, getThemePresetPatch("baseline"));
    previewAppearance(operation, {
      tokens: { radius: { basePx: 0 }, colors: { primary: "#7047eb" } },
    });
    finishAppearanceChange(operation);
  });
  expect(document.querySelector('[role="dialog"]')).toBe(dialog);
  expect(document.querySelector('input[type="email"]')).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  expect(document.activeElement).toBe(input);
  expect(document.body.textContent).toBe(previousError);
  expect(document.querySelector<HTMLInputElement>('input[autocomplete="off"]')?.value).toBe(
    "Retained draft",
  );
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 200 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute("data-form-label-name") ? 112 : 0;
  });
  const presentation = beginAppearanceChange();
  if (!presentation) {
    throw new Error("Expected presentation operation");
  }
  await act(async () => {
    previewAppearance(presentation, {
      form: {
        layout: "inline",
        labelAlign: "right",
        requiredMark: "tag",
        variant: "underlined",
        size: "large",
        labelWrap: "ellipsis",
        hasColon: false,
      },
    });
    finishAppearanceChange(presentation);
  });
  expect(document.querySelector('input[type="email"]')).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(input.closest<HTMLElement>("[data-form-field]")?.dataset.formVariant).toBe("underlined");
  expect(document.body.textContent).toContain("View and restore");
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).not.toBeNull(),
  );
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"][data-open]')).toBeNull(),
  );
  expect(document.querySelector('[role="dialog"]')).toBe(dialog);
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("deleted@example.test");
  const calls: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    if (url === "/api/rpc/user/create") {
      if (typeof options?.body !== "string") {
        throw new Error("Expected the native RPC JSON body");
      }
      calls.push(JSON.parse(options.body));
      return Response.json({ json: { userId: "019a17e4-3c4b-7000-8000-000000000003" } });
    }
    return Response.json({ json: { canResetPassword: true, canUseEmailCode: true } });
  });
  await fill('input[type="email"]', "accepted@example.test");
  await act(async () => button("Create user").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("User created"));
  expect(calls).toStrictEqual([
    {
      json: {
        name: "Retained draft",
        email: "accepted@example.test",
        password: "AbcD2345EfgH6789",
      },
    },
  ]);
});
