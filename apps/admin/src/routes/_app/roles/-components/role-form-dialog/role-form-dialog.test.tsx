// @vitest-environment jsdom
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

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import type { Role } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { TENON_ERRORS } from "@tenon/exceptions";

import { RoleFormDialog } from "./role-form-dialog.tsx";

const openRoleDialog = createDialogOpener(RoleFormDialog);
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Real forms and native SDK calls retain validation and field-error retirement; the editor opens
// through the route-level opener inside the signed-in layout's dialog provider.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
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
  const roles = createRoute({ getParentRoute: () => app, path: "roles" });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles])]),
    history: createMemoryHistory({ initialEntries: ["/roles"] }),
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
  return { i18n };
}
function input(name: string) {
  return document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
}
async function fill(name: string, value: string) {
  const target = input(name);
  if (!target) {
    throw new Error(`Expected ${name}`);
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function button(label: string) {
  const result = Array.from(document.querySelectorAll("button")).find(
    (element) => element.textContent === label || element.getAttribute("aria-label") === label,
  );
  if (!result) {
    throw new Error(`Expected ${label}`);
  }
  return result;
}
function basics() {
  const trigger = document.querySelector<HTMLElement>('[aria-label="Role details"]');
  if (!trigger) {
    throw new Error("Expected collapsible role details");
  }
  return trigger;
}
function invalidInputs() {
  return document.querySelectorAll('input[aria-invalid="true"]');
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
  };
}

it("shows an edit key read-only and omits it from the update wire", async () => {
  await mount();
  let wire: unknown;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void openRoleDialog({
      role: editedRole({ en: "Editors" }, 8),
      onViewDeleted() {},
      onAcknowledged: acknowledge,
    });
  });
  expect(input("key")).toBeNull();
  expect(document.querySelector('[data-form-name="key"] .tenon-form-read-only')?.textContent).toBe(
    "editors",
  );
  expect(document.body.textContent).toContain("Current members: 8");
  await fill("name.en", "Reviewers");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(wire).toStrictEqual({
    roleId: ROLE_ID,
    name: { en: "Reviewers" },
    permissions: ["user.read"],
  });
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});

it("opens collapsed basics on a deleted name's collision, focuses that field and leads the footer with recovery", async () => {
  await mount();
  const onViewDeleted = vi.fn<(keyword: string, roleId: string) => void>();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_BELONGS_TO_DELETED_ROLE", {
      ...TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE,
      data: { locale: "en", roleId: ROLE_ID },
    }),
  );
  await act(async () => {
    void openRoleDialog({ onViewDeleted });
  });
  await fill("key", "brand-new-key");
  await fill("name.en", "Reserved role name");
  await act(async () => basics().click());
  expect(basics().getAttribute("aria-expanded")).toBe("false");
  await act(async () => button("Save role").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("View deleted roles and restore"),
  );
  expect(basics().getAttribute("aria-expanded")).toBe("true");
  // The shell skips controls inside hidden content, so this focus proves the panel opened first.
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name.en")));
  expect(input("name.en")?.getAttribute("aria-invalid")).toBe("true");
  const footer = document.querySelector('[data-slot="dialog-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "View deleted roles and restore",
    "Cancel",
    "Save role",
  ]);
  // The draft goes without a prompt, and the list changes once the close is accepted.
  await act(async () => button("View deleted roles and restore").click());
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  await vi.waitFor(() => expect(onViewDeleted).toHaveBeenCalledWith("Reserved role name", ROLE_ID));
  expect(onViewDeleted).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});

it("places a Chinese collision on its field and retires it only when that field changes", async () => {
  await mount();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_TAKEN", { ...TENON_ERRORS.ROLE_NAME_TAKEN, data: { locale: "zh-CN" } }),
  );
  await act(async () => {
    void openRoleDialog({ onViewDeleted() {} });
  });
  await fill("key", "brand-new-key");
  await fill("name.en", "New role");
  await fill("name.zh-CN", "Reserved Chinese");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(invalidInputs()).toHaveLength(1));
  expect(input("name.zh-CN")?.getAttribute("aria-invalid")).toBe("true");
  expect(
    document.querySelector('[data-form-name="name.zh-CN"] [data-slot="field-error"]'),
  ).not.toBeNull();
  expect(document.body.textContent).not.toContain("View deleted roles and restore");
  await fill("name.en", "Other English");
  await fill("key", "another-new-key");
  expect(invalidInputs()).toHaveLength(1);
  await fill("name.zh-CN", "Changed Chinese");
  expect(invalidInputs()).toHaveLength(0);
});

it("keeps permission search and navigation out of a valid edit draft and prevents search Enter from saving", async () => {
  await mount();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  await act(async () => {
    void openRoleDialog({ role: editedRole({ en: "Editors" }), onViewDeleted() {} });
  });
  // Collapsed basics keep their fields registered.
  expect(basics().getAttribute("aria-expanded")).toBe("false");
  expect(input("name.en")).not.toBeNull();
  expect(input("name.zh-CN")).not.toBeNull();
  const search = document.querySelector<HTMLInputElement>('input[type="search"]');
  if (!search) {
    throw new Error("Expected permission search");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      search,
      "role.read",
    );
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    search.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Show selected only"]')?.click(),
  );
  expect(request).not.toHaveBeenCalled();
  await act(async () => button("Cancel").click());
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  expect(request).not.toHaveBeenCalled();
});

it("reopens collapsed registered basics for validation and preserves ordinary input Enter", async () => {
  await mount();
  const request = vi.spyOn(globalThis, "fetch");
  await act(async () => {
    void openRoleDialog({ onViewDeleted() {} });
  });
  expect(basics().getAttribute("aria-expanded")).toBe("true");
  await act(async () => basics().click());
  expect(basics().getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelectorAll('input[autocomplete="off"]:not([type="search"])')).toHaveLength(
    3,
  );
  await act(async () => button("Save role").click());
  expect(basics().getAttribute("aria-expanded")).toBe("true");
  expect(invalidInputs()).toHaveLength(2);
  await vi.waitFor(() => expect(document.activeElement).toBe(input("key")));
  expect(request).not.toHaveBeenCalled();
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  input("key")?.dispatchEvent(enter);
  expect(enter.defaultPrevented).toBe(false);
});

it("treats scoped selection as a dirty draft and saves only actual catalog grants through the create API", async () => {
  await mount();
  let wire: unknown;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void openRoleDialog({ onViewDeleted() {}, onAcknowledged: acknowledge });
  });
  await fill("key", "preview-editors");
  await fill("name.en", "Preview editors");
  const search = document.querySelector<HTMLInputElement>('input[type="search"]');
  if (!search) {
    throw new Error("Expected permission search");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      search,
      "create",
    );
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Select current results").click());
  await act(async () => button("Cancel").click());
  expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  expect(request).not.toHaveBeenCalled();
  await act(async () => button("Keep editing").click());
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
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
  await mount();
  let wire: unknown;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    wire = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void openRoleDialog({
      role: editedRole(original),
      onViewDeleted() {},
      onAcknowledged: acknowledge,
    });
  });
  expect(input("name.zh-CN")?.value).toBe(original["zh-CN"] ?? "");
  await fill("name.en", "Temporary English");
  await fill("name.zh-CN", "临时中文");
  await fill("name.en", english);
  await fill("name.zh-CN", chinese);
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(wire).toStrictEqual({ roleId: ROLE_ID, name: patch, permissions: ["user.read"] });
});

it("normalizes bilingual creation and rejects clearing English", async () => {
  const { i18n } = await mount();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  await act(async () => {
    void openRoleDialog({ onViewDeleted() {} });
  });
  await fill("key", "new-editors");
  await fill("name.en", " ");
  await fill("name.zh-CN", " 编辑 ");
  await act(async () => button("Save role").click());
  expect(request).not.toHaveBeenCalled();
  expect(input("name.en")?.getAttribute("aria-invalid")).toBe("true");
  await act(async () => {
    await i18n.loadLanguages("zh-CN");
    await i18n.changeLanguage("zh-CN");
  });
  expect(input("name.zh-CN")?.value).toBe(" 编辑 ");
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  await fill("name.en", " Editors ");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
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
  await mount();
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
  await act(async () => {
    void openRoleDialog({
      role: { ...editedRole({ en: "Editors", "zh-CN": "编辑" }), permissions: [] },
      onViewDeleted() {},
    });
  });
  expect(basics().getAttribute("aria-expanded")).toBe("false");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(invalidInputs()).toHaveLength(2));
  expect(basics().getAttribute("aria-expanded")).toBe("true");
  await vi.waitFor(() => expect(document.activeElement).toBe(input("name.en")));
  await fill("name.en", "Reviewers");
  await fill("name.en", "Editors");
  expect(invalidInputs()).toHaveLength(1);
  await fill("name.zh-CN", "审核");
  await fill("name.zh-CN", "编辑");
  expect(invalidInputs()).toHaveLength(0);
});

it("recovers a deleted Chinese reservation using only the explicit Chinese value", async () => {
  await mount();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    conflict("ROLE_NAME_BELONGS_TO_DELETED_ROLE", {
      ...TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE,
      data: { locale: "zh-CN", roleId: ROLE_ID },
    }),
  );
  const recover = vi.fn<(keyword: string, roleId: string) => void>();
  await act(async () => {
    void openRoleDialog({ onViewDeleted: recover });
  });
  await fill("key", "new-editors");
  await fill("name.en", "Unrelated English");
  await fill("name.zh-CN", " 保留中文 ");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(input("name.zh-CN")?.getAttribute("aria-invalid")).toBe("true"));
  // Only an edit to the reserved Chinese name retires the link.
  await fill("name.en", "Changed English");
  expect(document.body.textContent).toContain("View deleted roles and restore");
  await act(async () => button("View deleted roles and restore").click());
  await vi.waitFor(() => expect(recover).toHaveBeenCalledWith("保留中文", ROLE_ID));
  expect(recover).toHaveBeenCalledOnce();
});
