import NiceModal from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { SendUserWelcomeEmailDialog } from "#/routes/_app/system/users/-components/send-user-welcome-email-dialog/send-user-welcome-email-dialog.tsx";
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
  version: 4,
} as const;
let screen: Awaited<ReturnType<typeof render>> | undefined;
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
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  vi.restoreAllMocks();
});
// Ambient account context stays outside production props; only the real SDK HTTP boundary is mocked.
// Dialogs render inside the signed-in layout route, as the application's dialog provider does.
async function renderDialog() {
  await page.viewport(1280, 900);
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
    component: () => (
      <DialogProvider>
        <button type="button">Outside</button>
      </DialogProvider>
    ),
  });
  const home = createRoute({ getParentRoute: () => app, path: "/" });
  const router = createRouter({
    routeTree: base.addChildren([app.addChildren([home])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: false,
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
it("ordinary accounts cannot mount assignment catalog reads", async () => {
  actor.isSuperAdmin = false;
  await renderDialog();
  const fetch = vi.spyOn(globalThis, "fetch");
  void openAssignDialog({ user: { ...USER, roles: USER.roles.slice() } });
  // A denied opening leaves the page operable after the modal provider commits.
  await userEvent.click(button("Outside"));
  await expect.element(button("Outside")).toHaveFocus();
  expect(fetch).not.toHaveBeenCalled();
  expect(page.getByRole("dialog").query()).toBeNull();
});
it("seeds off-page roles and submits clear-to-empty replacement exactly once", async () => {
  actor.isSuperAdmin = true;
  await renderDialog();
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
  void openAssignDialog({
    user: { ...USER, roles: USER.roles.slice() },
    onAcknowledged: acknowledge,
    returnFocus: () => trigger,
  });
  await expect
    .poll(() =>
      page.getByRole("button", { name: "Remove Off-page role (off-page)", exact: true }).query(),
    )
    .not.toBeNull();
  await userEvent.click(button("Clear selection"));
  await userEvent.click(button("Assign roles"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(acknowledge.mock.calls[0]?.[0].rowId).toBe(USER.id);
  expect(input).toStrictEqual({ userId: USER.id, roleIds: [], version: 4 });
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("user/setRoles")),
  ).toHaveLength(1);
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  await expect.poll(() => document.activeElement).toBe(trigger);
});
it("lands a rejected assignment on the labelled picker and acknowledges nothing", async () => {
  actor.isSuperAdmin = true;
  await renderDialog();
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
  void openAssignDialog({
    user: { ...USER, roles: USER.roles.slice() },
    onAcknowledged: acknowledge,
  });
  // An unchanged selection cannot be saved, so the rejected save sends a changed one.
  await userEvent.click(button("Clear selection"));
  await userEvent.click(button("Assign roles"));
  await expect.poll(() => document.body.textContent).toContain("Check this field.");
  // Native field/label association is asserted alongside the picker's accessible group.
  const field = document.querySelector('[data-form-name="roleIds"]');
  const group = page.getByRole("group", { name: "Roles", exact: true }).element();
  expect(group?.getAttribute("aria-labelledby")).toBe(
    field?.querySelector("label")?.getAttribute("id"),
  );
  expect(group.getAttribute("data-form-invalid")).toBe("true");
  await expect.poll(() => document.activeElement).toBe(group);
  expect(acknowledge).not.toHaveBeenCalled();
  expect(page.getByRole("dialog").query()).not.toBeNull();
});
it("keeps Assign roles unavailable until the selection differs from the current roles, in any order", async () => {
  actor.isSuperAdmin = true;
  await renderDialog();
  const catalog = ["first", "second"].map((key, index) => ({
    id: `019a17e4-3c4b-7000-8000-00000000001${index + 1}`,
    key,
    name: { en: `${key} role` },
    status: "active",
    permissions: [],
    memberCount: 0,
    createdAt: "2026-10-01T00:00:00Z",
    version: 0,
  }));
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      json: {
        items: catalog,
        pagination: {
          page: 1,
          pageSize: 20,
          total: catalog.length,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    }),
  );
  void openAssignDialog({
    user: { ...USER, roles: catalog.map(({ id, key, name }) => ({ id, key, name })) },
  });
  const firstRole = page.getByRole("checkbox", { name: /first/ });
  await expect.element(firstRole).toBeChecked();
  await expect.element(button("Assign roles")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(firstRole);
  await expect.element(button("Assign roles")).not.toHaveAttribute("aria-disabled", "true");
  // Adding the first role back puts it last; the same roles in another order are no change.
  await userEvent.click(firstRole);
  await expect.element(firstRole).toBeChecked();
  await expect.element(button("Assign roles")).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(button("Assign roles"), { force: true });
  // A refused press changes nothing to wait for; a real input round trip lets a write that it
  // started reach fetch through the RPC link before the count.
  await userEvent.hover(firstRole);
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("user/setRoles")),
  ).toHaveLength(0);
});
it("resend cancellation makes no request and unavailable delivery stays retryable until acknowledged", async () => {
  await renderDialog();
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
  void NiceModal.show(SendUserWelcomeEmailDialog, { user: { ...USER, roles: [] } });
  await userEvent.click(button("Cancel"));
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  const acknowledge = vi.fn<() => void>();
  void NiceModal.show(SendUserWelcomeEmailDialog, {
    user: { ...USER, roles: [] },
    onAcknowledged: acknowledge,
  });
  await userEvent.click(button("Resend welcome email"));
  await expect.poll(() => fetch).toHaveBeenCalledOnce();
  // The rejection must have reached the dialog before its absence of acknowledgement means anything.
  await expect
    .element(page.getByRole("alertdialog"))
    .toMatchTextContent("Email delivery is unavailable.");
  expect(acknowledge).not.toHaveBeenCalled();
  expect(page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(button("Resend welcome email"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledTimes(2);
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
