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

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import type { Role } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { TENON_ERRORS } from "@tenon/exceptions";

import { RoleFormDialog } from "./role-form-dialog.tsx";

const openRoleDialog = createDialogOpener(RoleFormDialog);
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  vi.restoreAllMocks();
});
// Real forms and native SDK calls retain validation and field-error retirement; the editor opens
// through the route-level opener inside the signed-in layout's dialog provider.
async function renderDialog() {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({ me: { isSuperAdmin: true }, ability: defineAbilityFor(["role.read"]) }),
    component: () => <DialogProvider>{null}</DialogProvider>,
  });
  const roles = createRoute({ getParentRoute: () => app, path: "system/roles" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles])]),
    history: createMemoryHistory({ initialEntries: ["/system/roles"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { i18n };
}
const keyInput = page.getByRole("textbox", { name: "Key", exact: true, includeHidden: true });
const englishInput = page.getByRole("textbox", {
  name: "English name",
  exact: true,
  includeHidden: true,
});
const chineseInput = page.getByRole("textbox", {
  name: "Simplified Chinese name",
  exact: true,
  includeHidden: true,
});
const button = (name: string) => page.getByRole("button", { name, exact: true });
const basics = page.getByRole("button", { name: "Role details", exact: true });
const createUsers = page.getByRole("checkbox", { name: "Create users", exact: true });
function invalidInputs() {
  return page
    .getByRole("textbox", { includeHidden: true })
    .elements()
    .filter((input) => input.getAttribute("aria-invalid") === "true");
}
function conflict(code: string, tenon: object) {
  return Response.json(
    { json: { defined: true, code, message: "Reserved", data: { tenon } } },
    { status: 409 },
  );
}
function editedRole(name: Role["name"], memberCount = 0): Role {
  return {
    id: ROLE_ID,
    key: "editors",
    name,
    status: "active",
    permissions: ["user.read"],
    memberCount,
    createdAt: "2026-10-01T00:00:00Z",
    version: 3,
  };
}

it("shows an edit key read-only, omits it from the update wire and sends the row's version", async () => {
  await renderDialog();
  let wire: unknown;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  void openRoleDialog({
    role: editedRole({ en: "Editors" }, 8),
    onViewDeleted() {},
    onAcknowledged: acknowledge,
  });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(keyInput.query()).toBeNull();
  expect(document.querySelector('[data-form-name="key"] .tenon-form-read-only')?.textContent).toBe(
    "editors",
  );
  expect(document.body.textContent).toContain("Current members: 8");
  await userEvent.click(basics);
  await userEvent.fill(englishInput, "Reviewers");
  await userEvent.click(button("Save role"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(wire).toStrictEqual({
    roleId: ROLE_ID,
    name: { en: "Reviewers" },
    permissions: ["user.read"],
    version: 3,
  });
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
});

it("opens collapsed basics on a deleted name's collision, focuses that field and leads the footer with recovery", async () => {
  await renderDialog();
  const onViewDeleted = vi.fn<(keyword: string, roleId: string) => void>();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_BELONGS_TO_DELETED_ROLE", {
      ...TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE,
      data: { locale: "en", roleId: ROLE_ID },
    }),
  );
  void openRoleDialog({ onViewDeleted });
  await userEvent.fill(keyInput, "brand-new-key");
  await userEvent.fill(englishInput, "Reserved role name");
  await userEvent.click(basics);
  await expect.element(basics).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(button("Save role"));
  await expect.poll(() => document.body.textContent).toContain("View deleted roles and restore");
  await expect.element(basics).toHaveAttribute("aria-expanded", "true");
  // The shell skips controls inside hidden content, so this focus proves the panel opened first.
  await expect.poll(() => document.activeElement).toBe(englishInput.query());
  await expect.element(englishInput).toHaveAttribute("aria-invalid", "true");
  // The shell footer has no role; its button order is the recovery contract.
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "View deleted roles and restore",
    "Cancel",
    "Save role",
  ]);
  // The draft goes without a prompt, and the list changes once the close is accepted.
  await userEvent.click(button("View deleted roles and restore"));
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => onViewDeleted).toHaveBeenCalledWith("Reserved role name", ROLE_ID);
  expect(onViewDeleted).toHaveBeenCalledOnce();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
});

it("places a Chinese collision on its field and retires it only when that field changes", async () => {
  await renderDialog();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_TAKEN", { ...TENON_ERRORS.ROLE_NAME_TAKEN, data: { locale: "zh-CN" } }),
  );
  void openRoleDialog({ onViewDeleted() {} });
  await userEvent.fill(keyInput, "brand-new-key");
  await userEvent.fill(englishInput, "New role");
  await userEvent.fill(chineseInput, "Reserved Chinese");
  await userEvent.click(button("Save role"));
  await expect.poll(() => invalidInputs()).toHaveLength(1);
  expect(chineseInput.query()?.getAttribute("aria-invalid")).toBe("true");
  expect(
    document.querySelector('[data-form-name="name.zh-CN"] [data-slot="field-error"]'),
  ).not.toBeNull();
  expect(document.body.textContent).not.toContain("View deleted roles and restore");
  await userEvent.fill(englishInput, "Other English");
  await userEvent.fill(keyInput, "another-new-key");
  await expect.poll(() => invalidInputs().length).toBe(1);
  await userEvent.fill(chineseInput, "Changed Chinese");
  await expect.poll(() => invalidInputs().length).toBe(0);
});

it("keeps permission search and navigation out of a valid edit draft and prevents search Enter from saving", async () => {
  await renderDialog();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  void openRoleDialog({ role: editedRole({ en: "Editors" }), onViewDeleted() {} });
  // Collapsed basics keep their fields registered.
  await expect.element(basics).toHaveAttribute("aria-expanded", "false");
  expect(englishInput.query()).not.toBeNull();
  expect(chineseInput.query()).not.toBeNull();
  const search = page.getByRole("searchbox", { name: "Search permissions, modules or keys" });
  await userEvent.fill(search, "role.read");
  await userEvent.keyboard("{Enter}");
  await userEvent.click(page.getByRole("checkbox", { name: "Show selected only" }));
  expect(request).not.toHaveBeenCalled();
  await userEvent.click(button("Cancel"));
  expect(page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("reopens collapsed registered basics for validation and preserves ordinary input Enter", async () => {
  await renderDialog();
  const request = vi.spyOn(globalThis, "fetch");
  void openRoleDialog({ onViewDeleted() {} });
  await expect.element(basics).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(basics);
  await expect.element(basics).toHaveAttribute("aria-expanded", "false");
  expect(
    [keyInput.query(), englishInput.query(), chineseInput.query()].filter(Boolean),
  ).toHaveLength(3);
  await userEvent.click(button("Save role"));
  await expect.element(basics).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => invalidInputs().length).toBe(2);
  await expect.poll(() => document.activeElement).toBe(keyInput.query());
  expect(request).not.toHaveBeenCalled();
  await userEvent.fill(keyInput, "new-role");
  await userEvent.fill(englishInput, "New role");
  request.mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => request.mock.calls.length).toBe(1);
});

it("treats scoped selection as a dirty draft and saves only actual catalog grants through the create API", async () => {
  await renderDialog();
  let wire: unknown;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  void openRoleDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
  await userEvent.fill(keyInput, "preview-editors");
  await userEvent.fill(englishInput, "Preview editors");
  await userEvent.fill(
    page.getByRole("searchbox", { name: "Search permissions, modules or keys" }),
    "create",
  );
  await userEvent.click(button("Select current results"));
  await userEvent.click(button("Cancel"));
  expect(page.getByRole("alertdialog").query()).not.toBeNull();
  expect(request).not.toHaveBeenCalled();
  await userEvent.click(button("Keep editing"));
  await userEvent.click(button("Save role"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(wire).toStrictEqual({
    key: "preview-editors",
    name: { en: "Preview editors" },
    permissions: ["user.read", "user.create"],
  });
  expect(request).toHaveBeenCalledOnce();
});

it.each([
  {
    label: "English-only change",
    original: { en: "Editors", "zh-CN": "编辑" },
    english: " Reviewers ",
    chinese: "编辑",
    patch: { en: "Reviewers" },
  },
  {
    label: "Chinese-only change",
    original: { en: "Editors", "zh-CN": "编辑" },
    english: "Editors",
    chinese: " 审核 ",
    patch: { "zh-CN": "审核" },
  },
  {
    label: "clear Chinese",
    original: { en: "Editors", "zh-CN": "编辑" },
    english: "Editors",
    chinese: " ",
    patch: { "zh-CN": null },
  },
  {
    label: "unchanged names",
    original: { en: "Editors", "zh-CN": "编辑" },
    english: "Editors",
    chinese: "编辑",
    patch: {},
  },
  {
    label: "trim-only edits",
    original: { en: "Editors", "zh-CN": "编辑" },
    english: " Editors ",
    chinese: " 编辑 ",
    patch: {},
  },
  {
    label: "blank absent Chinese",
    original: { en: "Editors" },
    english: "Editors",
    chinese: " ",
    patch: {},
  },
])("sends semantic per-language patches: $label", async ({ original, english, chinese, patch }) => {
  await renderDialog();
  let wire: unknown;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  void openRoleDialog({
    role: editedRole(original),
    onViewDeleted() {},
    onAcknowledged: acknowledge,
  });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await userEvent.click(basics);
  await expect.element(chineseInput).toHaveValue(original["zh-CN"] ?? "");
  await userEvent.fill(englishInput, "Temporary English");
  await userEvent.fill(chineseInput, "临时中文");
  await userEvent.fill(englishInput, english);
  await userEvent.fill(chineseInput, chinese);
  // A changed permission set keeps Save available when the names alone match the role.
  await userEvent.click(createUsers);
  await userEvent.click(button("Save role"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(wire).toStrictEqual({
    roleId: ROLE_ID,
    name: patch,
    permissions: ["user.read", "user.create"],
    version: 3,
  });
});

it("keeps an edit's Save unavailable until a trimmed name or the permission set changes", async () => {
  await renderDialog();
  const request = vi.spyOn(globalThis, "fetch");
  // The stored set is out of catalog order, which the editor's own changes keep.
  void openRoleDialog({
    role: { ...editedRole({ en: "Editors" }), permissions: ["role.read", "user.read"] },
    onViewDeleted() {},
  });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const save = button("Save role");
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(basics);
  // Surrounding spaces and a blank Chinese name in place of an absent one are not changes.
  await userEvent.fill(englishInput, " Editors ");
  await userEvent.fill(chineseInput, " ");
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await userEvent.fill(englishInput, "Reviewers");
  await expect.element(save).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.fill(englishInput, "Editors");
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  const readRoles = page.getByRole("checkbox", { name: "Read roles", exact: true });
  await userEvent.click(page.getByRole("button", { name: /^Roles/ }));
  await userEvent.click(readRoles);
  await expect.element(save).not.toHaveAttribute("aria-disabled", "true");
  // Adding the first permission back returns the same set in catalog order.
  await userEvent.click(readRoles);
  await expect.element(readRoles).toBeChecked();
  await expect.element(save).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(save, { force: true });
  // A refused press changes nothing to wait for; a real input round trip lets a write that it
  // started reach fetch through the RPC link before the count.
  await userEvent.hover(englishInput);
  expect(request).not.toHaveBeenCalled();
});

it("normalizes bilingual creation and rejects clearing English", async () => {
  const { i18n } = await renderDialog();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  void openRoleDialog({ onViewDeleted() {} });
  await userEvent.fill(keyInput, "new-editors");
  await userEvent.fill(englishInput, " ");
  await userEvent.fill(chineseInput, " 编辑 ");
  await userEvent.click(button("Save role"));
  expect(request).not.toHaveBeenCalled();
  await expect.element(englishInput).toHaveAttribute("aria-invalid", "true");
  await i18n.loadLanguages("zh-CN");
  await i18n.changeLanguage("zh-CN");
  await expect
    .element(page.getByRole("textbox", { name: "简体中文名称", includeHidden: true }))
    .toHaveValue(" 编辑 ");
  await i18n.changeLanguage("en");
  await userEvent.fill(englishInput, " Editors ");
  await userEvent.click(button("Save role"));
  await expect.poll(() => request).toHaveBeenCalledOnce();
  const body = request.mock.calls[0]?.[1]?.body;
  if (typeof body !== "string") {
    throw new Error("Expected a serialized Role input");
  }
  expect(JSON.parse(body).json).toStrictEqual({
    key: "new-editors",
    name: { en: "Editors", "zh-CN": "编辑" },
    permissions: [],
  });
});

it("binds nested BAD_REQUEST to collapsed actual-value controls and permanently retires each error", async () => {
  await renderDialog();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      {
        json: {
          defined: true,
          code: "BAD_REQUEST",
          message: "Invalid",
          data: {
            tenon: {
              ...TENON_ERRORS.BAD_REQUEST,
              data: {
                issues: [
                  { path: ["name", "en"], code: "MAX_LENGTH", params: { max: 64 } },
                  { path: ["name", "zh-CN"], code: "MAX_LENGTH", params: { max: 64 } },
                ],
              },
            },
          },
        },
      },
      { status: 400 },
    ),
  );
  void openRoleDialog({
    role: { ...editedRole({ en: "Editors", "zh-CN": "编辑" }), permissions: [] },
    onViewDeleted() {},
  });
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect.element(basics).toHaveAttribute("aria-expanded", "false");
  // A permission change makes the draft savable while the basics stay collapsed.
  await userEvent.click(createUsers);
  await userEvent.click(button("Save role"));
  await expect.poll(() => invalidInputs()).toHaveLength(2);
  await expect.element(basics).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => document.activeElement).toBe(englishInput.query());
  await userEvent.fill(englishInput, "Reviewers");
  await userEvent.fill(englishInput, "Editors");
  await expect.poll(() => invalidInputs().length).toBe(1);
  await userEvent.fill(chineseInput, "审核");
  await userEvent.fill(chineseInput, "编辑");
  await expect.poll(() => invalidInputs().length).toBe(0);
});

it("recovers a deleted Chinese reservation using only the explicit Chinese value", async () => {
  await renderDialog();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_BELONGS_TO_DELETED_ROLE", {
      ...TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE,
      data: { locale: "zh-CN", roleId: ROLE_ID },
    }),
  );
  const recover = vi.fn<(keyword: string, roleId: string) => void>();
  void openRoleDialog({ onViewDeleted: recover });
  await userEvent.fill(keyInput, "new-editors");
  await userEvent.fill(englishInput, "Unrelated English");
  await userEvent.fill(chineseInput, " 保留中文 ");
  await userEvent.click(button("Save role"));
  await expect.poll(() => chineseInput.query()?.getAttribute("aria-invalid")).toBe("true");
  // Only an edit to the reserved Chinese name retires the link.
  await userEvent.fill(englishInput, "Changed English");
  expect(document.body.textContent).toContain("View deleted roles and restore");
  await userEvent.click(button("View deleted roles and restore"));
  await expect.poll(() => recover).toHaveBeenCalledWith("保留中文", ROLE_ID);
  expect(recover).toHaveBeenCalledOnce();
});
