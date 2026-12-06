import NiceModal from "@ebay/nice-modal-react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import { AddRoleMembersDialog } from "#/routes/_app/system/roles/-components/add-role-members-dialog/add-role-members-dialog.tsx";
import { DeleteRoleDialog } from "#/routes/_app/system/roles/-components/delete-role-dialog/delete-role-dialog.tsx";
import { RemoveRoleMemberDialog } from "#/routes/_app/system/roles/-components/remove-role-member-dialog/remove-role-member-dialog.tsx";
import { defineAbilityFor } from "@tenon/contracts/permissions";

import { RoleMembersDialog } from "./role-members-dialog.tsx";

const openAddDialog = createDialogOpener(AddRoleMembersDialog);
const actor = { hasUserRead: true, isSuperAdmin: false };
const ROLE = {
  id: "019a17e4-3c4b-7000-8000-000000000010",
  key: "readers",
  name: { en: "Readers" },
  status: "active",
  permissions: [],
  memberCount: 11,
  createdAt: "2026-10-01T00:00:00Z",
  version: 0,
} as const;
const USER = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
  name: "Disabled member",
  email: "member@example.test",
  status: "disabled",
  isSuperAdmin: false,
  twoFactorEnabled: false,
  roles: [],
  lastSignInAt: null,
  createdAt: "2026-10-01T00:00:00Z",
  version: 0,
} as const;
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});
// The real member hooks cross HTTP while the ambient account context controls mounting; dialogs
// render inside the signed-in layout route's dialog provider, as the application's do.
async function renderDialog() {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces(["role", "user"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { isSuperAdmin: actor.isSuperAdmin },
      ability: defineAbilityFor(actor.hasUserRead ? ["role.read", "user.read"] : ["role.read"]),
    }),
    component: () => (
      <DialogProvider>
        <button type="button">Outside</button>
      </DialogProvider>
    ),
  });
  const roles = createRoute({ getParentRoute: () => app, path: "system/roles" });
  const history = createMemoryHistory({ initialEntries: ["/system/roles"] });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles])]),
    history,
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { i18n, history };
}
// Dialog navigation remains local rather than replacing the Roles page address.
const button = (name: string) => page.getByRole("button", { name, exact: true });
it("role.read alone mounts no member query", async () => {
  actor.hasUserRead = false;
  actor.isSuperAdmin = false;
  await renderDialog();
  const fetch = vi.spyOn(globalThis, "fetch");
  void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  // A denied opening leaves the page operable after the modal provider commits.
  await userEvent.click(button("Outside"));
  await expect.element(button("Outside")).toHaveFocus();
  expect(fetch).not.toHaveBeenCalled();
  expect(page.getByRole("dialog").query()).toBeNull();
});
it("reads members twenty at a time, retains disabled status and corrects a removed last page without a second read", async () => {
  actor.hasUserRead = true;
  actor.isSuperAdmin = true;
  const { history } = await renderDialog();
  let removed = false;
  const inputs: unknown[] = [];
  const hrefBefore = history.location.href;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = requestPath(url);
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    if (path.endsWith("removeMember")) {
      removed = true;
      return Response.json({ json: { roleId: ROLE.id } });
    }
    inputs.push(input);
    return Response.json({
      json: {
        items: removed ? [] : [USER],
        pagination: {
          page: removed ? 1 : input.page,
          pageSize: 20,
          total: removed ? 0 : 21,
          pageCount: removed ? 0 : 2,
          hasNextPage: !removed && input.page === 1,
          hasPreviousPage: !removed && input.page > 1,
        },
      },
    });
  });
  void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  await expect.poll(() => document.body.textContent).toContain("Disabled member");
  expect(inputs[0]).toMatchObject({ roleId: ROLE.id, pageSize: 20, page: 1 });
  expect(document.body.textContent).toContain("Disabled");
  // The dialog is a search list, not a form: its search and buttons keep the native 32px, settled
  // once the dialog's opening animation ends.
  const controls = [
    page.getByRole("textbox", { name: "Search name or email…", exact: true }),
    button("Add members"),
    page.getByRole("button", { name: "Remove Disabled member?", exact: true }),
    button("Next"),
  ];
  await expect
    .poll(() => controls.map((control) => control.element().getBoundingClientRect().height))
    .toStrictEqual([32, 32, 32, 32]);
  await userEvent.click(button("Next"));
  await expect.poll(() => document.body.textContent).toContain("Page 2 of 2");
  await userEvent.click(page.getByRole("button", { name: "Remove Disabled member?", exact: true }));
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }),
  );
  await expect.poll(() => document.body.textContent).toContain("No members yet");
  expect(inputs).toHaveLength(3);
  expect(history.location.href).toBe(hrefBefore);
  expect(history.length).toBe(1);
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("removeMember")),
  ).toHaveLength(1);
});
// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}

it.each(["members", "add", "remove", "delete"] as const)(
  "updates literal role names in %s dialog titles/descriptions without language-only reads",
  async (kind) => {
    actor.hasUserRead = true;
    actor.isSuperAdmin = true;
    const { i18n } = await renderDialog();
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
      const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
      return Response.json({
        json: {
          items: [],
          pagination: {
            page: 1,
            pageSize: input.pageSize,
            total: 0,
            pageCount: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
      });
    });
    const name = {
      en: "{{name}} $t(other) <strong>Editor</strong>",
      "zh-CN": "{{名字}} $t(other) <strong>编辑</strong>",
    };
    const role = { ...ROLE, name, permissions: [] };
    switch (kind) {
      case "members":
        void NiceModal.show(RoleMembersDialog, { role });
        break;
      case "add":
        void openAddDialog({ role });
        break;
      case "remove":
        void NiceModal.show(RemoveRoleMemberDialog, { role, user: { ...USER, roles: [] } });
        break;
      case "delete":
        void NiceModal.show(DeleteRoleDialog, {
          role,
          undoDelete: vi.fn<() => Promise<{ roleId: string }>>(),
        });
        break;
    }
    await expect.poll(() => document.body.textContent).toContain(name.en);
    const reads = kind === "members" || kind === "add" ? 1 : 0;
    await expect.poll(() => request).toHaveBeenCalledTimes(reads);
    await i18n.loadLanguages("zh-CN");
    await i18n.changeLanguage("zh-CN");
    expect(document.body.textContent).toContain(name["zh-CN"]);
    expect(document.querySelector("strong")).toBeNull();
    // A language-only read would start from an effect after the commit; one real input round trip
    // lets it reach fetch before the count is read.
    await userEvent.hover(document.body);
    expect(request).toHaveBeenCalledTimes(reads);
    expect(
      Boolean(
        document.querySelector(
          `[aria-label="${i18n.t("role:dialog.membersTitle", { name: name["zh-CN"] })}"]`,
        ),
      ),
    ).toBe(kind === "members");
  },
);

it("shows paused member reads without loading or empty conclusions", async () => {
  actor.hasUserRead = true;
  actor.isSuperAdmin = true;
  onlineManager.setOnline(false);
  await renderDialog();
  const transport = vi.spyOn(window, "fetch");
  void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  await expect
    .element(
      page.getByText("You're offline. Loading will continue when you're back online.", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(transport).not.toHaveBeenCalled();
  await expect
    .element(page.getByText(/^Loading(?:…|\.{3})?$/, { exact: true }))
    .not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain("No members");
  expect(document.body.textContent).not.toContain("No eligible users");
});

it("keeps the paused previous-member qualifier above an overflowing list", async () => {
  actor.hasUserRead = true;
  actor.isSuperAdmin = true;
  await renderDialog();
  const users = Array.from({ length: 20 }, (_, index) => ({
    ...USER,
    id: `019a17e4-3c4b-7000-8000-${String(index + 30).padStart(12, "0")}`,
    name: `Member ${index}`,
  }));
  vi.spyOn(window, "fetch").mockResolvedValue(
    Response.json({
      json: {
        items: users,
        pagination: {
          page: 1,
          pageSize: 20,
          total: 20,
          pageCount: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    }),
  );
  void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  await expect.poll(() => page.getByRole("row").elements().length).toBe(21);
  onlineManager.setOnline(false);
  await userEvent.fill(
    page.getByRole("textbox", { name: "Search name or email…", exact: true }),
    "Other",
  );
  const waiting = page.getByText(
    "You're offline. Showing previous results; loading will continue when you're back online.",
    { exact: true },
  );
  await expect.element(waiting).toBeVisible();
  const scrollbox = page.getByRole("table").element().parentElement;
  if (!scrollbox) {
    throw new Error("Expected member list scrollbox");
  }
  expect(scrollbox.scrollHeight).toBeGreaterThan(scrollbox.clientHeight);
  expect(scrollbox.scrollTop).toBe(0);
  expect(waiting.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    scrollbox.getBoundingClientRect().top,
  );
  expect(waiting.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  expect(waiting.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(scrollbox.contains(waiting.element())).toBe(false);
});
