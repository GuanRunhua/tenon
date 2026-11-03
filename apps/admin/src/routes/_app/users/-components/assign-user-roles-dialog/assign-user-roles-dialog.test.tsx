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
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { SendUserSetupEmailDialog } from "#/routes/_app/users/-components/send-user-setup-email-dialog/send-user-setup-email-dialog.tsx";
import { defineAbilityFor, PERMISSIONS } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, VALIDATION_RULES } from "@tenon/exceptions";

import { AssignUserRolesDialog } from "./assign-user-roles-dialog.tsx";

const openAssignDialog = createDialogOpener(AssignUserRolesDialog);
const actor = { isSuperAdmin: true };
const USER = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
  name: "Member",
  email: "member@example.test",
  status: "password-setup-required",
  isSuperAdmin: false,
  roles: [
    {
      id: "019a17e4-3c4b-7000-8000-000000000010",
      key: "off-page",
      name: { en: "Off-page role" },
    },
  ],
  lastSignInAt: null,
  twoFactorEnabled: false,
  createdAt: "2026-10-01T00:00:00Z",
} as const;
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
let account: ReturnType<typeof createAccount>;

// Router and Query share the same session fixture, including native follow-up account reads.
function createAccount() {
  return {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    name: "Administrator",
    email: "admin@example.test",
    locale: "en" as const,
    lastSignInAt: null,
    isPasswordSetupRequired: false,
    isSuperAdmin: actor.isSuperAdmin,
    permissions: actor.isSuperAdmin ? [...PERMISSIONS] : [],
    preferences: preferencesSchema.parse({}),
  };
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Ambient account context stays outside production props; only the real SDK HTTP boundary is mocked.
// Dialogs render inside the signed-in layout route, as the application's dialog provider does.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const i18n = createI18n();
  await i18n.loadNamespaces(["user", "role"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  account = createAccount();
  setCachedAccount(queryClient, account);
  const base = createRootRoute();
  const app = createRoute({
    getParentRoute: () => base,
    id: "_app",
    beforeLoad: () => ({ me: account, ability: defineAbilityFor(account.permissions) }),
    component: () => <DialogProvider>{null}</DialogProvider>,
  });
  const home = createRoute({ getParentRoute: () => app, path: "/" });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([home])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: false,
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
it("ordinary accounts cannot mount assignment catalog reads", async () => {
  actor.isSuperAdmin = false;
  await mount();
  const fetch = vi.spyOn(globalThis, "fetch");
  await act(async () => {
    void openAssignDialog({ user: { ...USER, roles: USER.roles.slice() } });
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).toBeNull();
});
it("seeds off-page roles and submits clear-to-empty replacement exactly once", async () => {
  actor.isSuperAdmin = true;
  await mount();
  let input: unknown;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (requestPath(url).endsWith("account/me")) {
      return Response.json({ json: account });
    }
    if (requestPath(url).endsWith("role/list")) {
      return Response.json({
        json: {
          items: [],
          pagination: {
            page: 1,
            pageSize: 20,
            total: 0,
            pageCount: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      });
    }
    input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { userId: USER.id } });
  });
  const trigger = document.createElement("button");
  document.body.append(trigger);
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openAssignDialog({
      user: { ...USER, roles: USER.roles.slice() },
      onAcknowledged: acknowledge,
      returnFocus: () => trigger,
    });
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[aria-label="Remove Off-page role (off-page)"]')).not.toBeNull(),
  );
  await act(async () => button("Clear selection").click());
  await act(async () => button("Assign roles").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(acknowledge.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(input).toStrictEqual({ userId: USER.id, roleIds: [] });
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("user/setRoles")),
  ).toHaveLength(1);
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});
it("lands a rejected assignment on the labelled picker and acknowledges nothing", async () => {
  actor.isSuperAdmin = true;
  await mount();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (requestPath(url).endsWith("role/list")) {
      return Response.json({
        json: {
          items: [],
          pagination: {
            page: 1,
            pageSize: 20,
            total: 0,
            pageCount: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      });
    }
    return Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: TENON_ERRORS.BAD_REQUEST.message,
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: { issues: [{ path: ["roleIds"], code: VALIDATION_RULES.INVALID_VALUE.code }] },
            },
          },
        },
      },
      { status: 400 },
    );
  });
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openAssignDialog({
      user: { ...USER, roles: USER.roles.slice() },
      onAcknowledged: acknowledge,
    });
  });
  await act(async () => button("Assign roles").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Check this field."));
  const field = document.querySelector('[data-form-name="roleIds"]');
  const group = field?.querySelector<HTMLElement>("[role=group]");
  expect(group?.getAttribute("aria-labelledby")).toBe(
    field?.querySelector("label")?.getAttribute("id"),
  );
  expect(group?.dataset.formInvalid).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(group));
  expect(acknowledge).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
});
it("resend cancellation makes no request and unavailable delivery stays retryable until acknowledged", async () => {
  await mount();
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementationOnce(async () =>
      Response.json(
        {
          json: {
            defined: true,
            code: "SETUP_EMAIL_UNAVAILABLE",
            message: "Unavailable",
            data: { tenon: TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE },
          },
        },
        { status: 409 },
      ),
    )
    .mockImplementation(async () => Response.json({ json: { userId: USER.id } }));
  await act(async () => {
    void NiceModal.show(SendUserSetupEmailDialog, { user: { ...USER, roles: [] } });
  });
  await act(async () => button("Cancel").click());
  await vi.waitFor(() => expect(document.querySelector("[role=alertdialog]")).toBeNull());
  expect(fetch).not.toHaveBeenCalled();
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void NiceModal.show(SendUserSetupEmailDialog, {
      user: { ...USER, roles: [] },
      onAcknowledged: acknowledge,
    });
  });
  await act(async () => button("Resend setup email").click());
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(acknowledge).not.toHaveBeenCalled();
  expect(document.querySelector("[role=alertdialog]")).not.toBeNull();
  await act(async () => button("Resend setup email").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledTimes(2);
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
