// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { RoleFormDialog } from "./role-form-dialog.tsx";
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
// Real forms and native SDK calls retain validation and field-error retirement.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <NiceModal.Provider />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
}
// Base UI associates fields; the three concrete inputs keep their authored order.
async function fill(index: number, value: string) {
  const input = document.querySelectorAll<HTMLInputElement>('input[autocomplete="off"]')[index];
  if (!input) {
    throw new Error("Expected role text field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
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
it("keeps an edit key readonly and omits it from the update wire", async () => {
  await mount();
  let input: unknown;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void NiceModal.show(RoleFormDialog, {
      role: {
        id: ROLE_ID,
        key: "editors",
        nameEn: "Editors",
        nameZh: null,
        status: "active",
        permissions: ["user.read"],
        memberCount: 8,
        createdAt: "2026-10-01T00:00:00Z",
      },
      onViewDeleted() {},
      onAcknowledged: acknowledge,
    });
  });
  expect(document.querySelector<HTMLInputElement>('input[autocomplete="off"]')?.readOnly).toBe(
    true,
  );
  expect(document.body.textContent).toContain("Current members: 8");
  await fill(1, "Reviewers");
  await act(async () => button("Save role").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(input).toStrictEqual({
    roleId: ROLE_ID,
    nameEn: "Reviewers",
    nameZh: null,
    permissions: ["user.read"],
  });
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
});
it("recovers a deleted-name collision using the collided name even when its role key differs", async () => {
  await mount();
  const onViewDeleted = vi.fn<(keyword: string, roleId: string) => void>();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      {
        json: {
          defined: true,
          code: "ROLE_NAME_BELONGS_TO_DELETED_ROLE",
          message: "Reserved",
          data: {
            tenon: {
              ...TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE,
              data: { locale: "en", roleId: ROLE_ID },
            },
          },
        },
      },
      { status: 409 },
    ),
  );
  await act(async () => {
    void NiceModal.show(RoleFormDialog, { onViewDeleted });
  });
  await fill(0, "brand-new-key");
  await fill(1, "Reserved role name");
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Role details"]')?.click(),
  );
  await act(async () => button("Save role").click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("View deleted roles and restore"),
  );
  expect(document.querySelector('[aria-label="Role details"]')?.getAttribute("aria-expanded")).toBe(
    "true",
  );
  await vi.waitFor(() =>
    expect(document.querySelector('input[aria-invalid="true"]')).toBe(document.activeElement),
  );
  await act(async () => button("View deleted roles and restore").click());
  expect(onViewDeleted).toHaveBeenCalledWith("Reserved role name", ROLE_ID);
});
it("places a Chinese collision on its field and clears that server feedback after editing", async () => {
  await mount();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(
      {
        json: {
          defined: true,
          code: "ROLE_NAME_TAKEN",
          message: "Reserved",
          data: { tenon: { ...TENON_ERRORS.ROLE_NAME_TAKEN, data: { locale: "zh-CN" } } },
        },
      },
      { status: 409 },
    ),
  );
  await act(async () => {
    void NiceModal.show(RoleFormDialog, { onViewDeleted() {} });
  });
  await fill(0, "brand-new-key");
  await fill(1, "New role");
  await fill(2, "Reserved Chinese");
  await act(async () => button("Save role").click());
  await vi.waitFor(() =>
    expect(document.querySelectorAll('input[aria-invalid="true"]')).toHaveLength(1),
  );
  const field = document.querySelector('input[aria-invalid="true"]')?.parentElement;
  expect(field?.textContent).toContain("Simplified Chinese name");
  await fill(0, "another-new-key");
  expect(document.querySelectorAll('input[aria-invalid="true"]')).toHaveLength(1);
  await fill(2, "Changed Chinese");
  expect(document.querySelectorAll('input[aria-invalid="true"]')).toHaveLength(0);
});

it("keeps permission search and navigation out of a valid edit draft and prevents search Enter from saving", async () => {
  await mount();
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { roleId: ROLE_ID } }));
  await act(async () => {
    void NiceModal.show(RoleFormDialog, {
      role: {
        id: ROLE_ID,
        key: "editors",
        nameEn: "Editors",
        nameZh: null,
        status: "active",
        permissions: ["user.read"],
        memberCount: 0,
        createdAt: "2026-10-01T00:00:00Z",
      },
      onViewDeleted() {},
    });
  });
  const basics = document.querySelector<HTMLElement>('[aria-label="Role details"]');
  expect(basics?.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelectorAll('input[autocomplete="off"]:not([type="search"])')).toHaveLength(
    3,
  );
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
  expect(request).not.toHaveBeenCalled();
});

it("reopens collapsed registered basics for validation and preserves ordinary input Enter", async () => {
  await mount();
  const request = vi.spyOn(globalThis, "fetch");
  await act(async () => {
    void NiceModal.show(RoleFormDialog, { onViewDeleted() {} });
  });
  const basics = document.querySelector<HTMLElement>('[aria-label="Role details"]');
  if (!basics) {
    throw new Error("Expected collapsible role details");
  }
  expect(basics.getAttribute("aria-expanded")).toBe("true");
  await act(async () => basics.click());
  expect(basics.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelectorAll('input[autocomplete="off"]:not([type="search"])')).toHaveLength(
    3,
  );
  await act(async () => button("Save role").click());
  expect(basics.getAttribute("aria-expanded")).toBe("true");
  expect(document.querySelectorAll('input[aria-invalid="true"]')).toHaveLength(2);
  await vi.waitFor(() =>
    expect(document.querySelector('input[aria-invalid="true"]')).toBe(document.activeElement),
  );
  expect(request).not.toHaveBeenCalled();
  const key = document.querySelector<HTMLInputElement>('input[autocomplete="off"]');
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  key?.dispatchEvent(enter);
  expect(enter.defaultPrevented).toBe(false);
});

it("treats scoped selection as a dirty draft and saves only actual catalog grants through the create API", async () => {
  await mount();
  let input: unknown;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({ json: { roleId: ROLE_ID } });
  });
  const acknowledge = vi.fn<() => void>();
  await act(async () => {
    void NiceModal.show(RoleFormDialog, { onViewDeleted() {}, onAcknowledged: acknowledge });
  });
  await fill(0, "preview-editors");
  await fill(1, "Preview editors");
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
  expect(input).toStrictEqual({
    key: "preview-editors",
    nameEn: "Preview editors",
    permissions: ["user.read", "user.create"],
  });
  expect(request).toHaveBeenCalledOnce();
});
