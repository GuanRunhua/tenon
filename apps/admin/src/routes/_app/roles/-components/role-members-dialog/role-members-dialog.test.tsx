// @vitest-environment jsdom
import NiceModal from "@ebay/nice-modal-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { AddRoleMembersDialog } from "#/routes/_app/roles/-components/add-role-members-dialog/add-role-members-dialog.tsx";
import { DeleteRoleDialog } from "#/routes/_app/roles/-components/delete-role-dialog/delete-role-dialog.tsx";
import { RemoveRoleMemberDialog } from "#/routes/_app/roles/-components/remove-role-member-dialog/remove-role-member-dialog.tsx";

import { RoleMembersDialog } from "./role-members-dialog.tsx";
const actor = vi.hoisted(() => ({ hasUserRead: true, isSuperAdmin: false }));
vi.mock("@tanstack/react-router", async () => {
  const { defineAbilityFor } = await import("@tenon/contracts/permissions");
  return {
    getRouteApi: () => ({
      useRouteContext: () => ({
        me: { isSuperAdmin: actor.isSuperAdmin },
        ability: defineAbilityFor(actor.hasUserRead ? ["role.read", "user.read"] : ["role.read"]),
      }),
    }),
  };
});
const ROLE = {
  id: "019a17e4-3c4b-7000-8000-000000000010",
  key: "readers",
  name: { en: "Readers" },
  status: "active",
  permissions: [],
  memberCount: 11,
  createdAt: "2026-10-01T00:00:00Z",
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
} as const;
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
// The real member hooks cross HTTP while the ambient account context controls mounting.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces(["role", "user"]);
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
  return { i18n };
}
// Dialog navigation remains local rather than replacing the Roles page address.
function button(label: string) {
  const result = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label,
  );
  if (!result) {
    throw new Error(`Expected ${label}`);
  }
  return result;
}
it("role.read alone mounts no member query", async () => {
  actor.hasUserRead = false;
  actor.isSuperAdmin = false;
  await mount();
  const fetch = vi.spyOn(globalThis, "fetch");
  await act(async () => {
    void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).toBeNull();
});
it("reads members ten at a time, retains disabled status and corrects a removed last page without a second read", async () => {
  actor.hasUserRead = true;
  actor.isSuperAdmin = true;
  await mount();
  let removed = false;
  const inputs: unknown[] = [];
  const locationBefore = location.href;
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
          pageSize: 10,
          total: removed ? 0 : 11,
          pageCount: removed ? 0 : 2,
          hasNextPage: !removed && input.page === 1,
          hasPreviousPage: !removed && input.page > 1,
        },
      },
    });
  });
  await act(async () => {
    void NiceModal.show(RoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Disabled member"));
  expect(inputs[0]).toMatchObject({ roles: ROLE.id, pageSize: 10, page: 1 });
  expect(document.body.textContent).toContain("Disabled");
  await act(async () => button("Next").click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("Page 2 of 2"));
  await act(async () => button("Remove").click());
  await vi.waitFor(() => expect(document.querySelector("[role=alertdialog]")).not.toBeNull());
  const confirm = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[role=alertdialog] button"),
  ).find((item) => item.textContent === "Remove");
  if (!confirm) {
    throw new Error("Expected removal confirmation");
  }
  await act(async () => confirm.click());
  await vi.waitFor(() => expect(document.body.textContent).toContain("No members yet"));
  expect(inputs).toHaveLength(3);
  expect(location.href).toBe(locationBefore);
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("removeMember")),
  ).toHaveLength(1);
});
it("keeps Next available when every candidate on a page is excluded", async () => {
  actor.hasUserRead = true;
  actor.isSuperAdmin = true;
  await mount();
  const inputs: unknown[] = [];
  const locationBefore = location.href;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    inputs.push(input);
    return Response.json({
      json: {
        items:
          input.page === 1
            ? [
                { ...USER, isSuperAdmin: true },
                {
                  ...USER,
                  id: "019a17e4-3c4b-7000-8000-000000000021",
                  name: "Existing member",
                  roles: [{ id: ROLE.id, key: ROLE.key, name: ROLE.name }],
                },
              ]
            : [{ ...USER, name: "Later eligible user" }],
        pagination: {
          page: input.page,
          pageSize: 20,
          total: 121,
          pageCount: 7,
          hasNextPage: input.page < 7,
          hasPreviousPage: input.page > 1,
        },
      },
    });
  });
  await act(async () => {
    void NiceModal.show(AddRoleMembersDialog, { role: { ...ROLE, permissions: [] } });
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("No eligible users on this page"),
  );
  expect(button("Next").disabled).toBe(false);
  await act(async () => button("Next").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[aria-label="Later eligible user"]')).not.toBeNull(),
  );
  await act(async () => button("Add members").click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="group"][aria-invalid="true"]')).not.toBeNull(),
  );
  const group = document.querySelector('[role="group"][aria-invalid="true"]');
  const descriptions = group
    ?.getAttribute("aria-describedby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  expect(descriptions?.[0]).toBe("Required");
  expect(descriptions).toHaveLength(2);
  expect(descriptions?.[1]).toBeTruthy();
  const candidate = group?.querySelector<HTMLElement>(
    '[role="checkbox"][aria-label="Later eligible user"]',
  );
  expect(candidate?.getAttribute("aria-labelledby")).not.toBe(
    group?.getAttribute("aria-labelledby"),
  );
  await act(async () => candidate?.click());
  await vi.waitFor(() => expect(group?.getAttribute("aria-invalid")).toBe("false"));
  expect(inputs).toHaveLength(2);
  expect(location.href).toBe(locationBefore);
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
    const { i18n } = await mount();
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
    await act(async () => {
      switch (kind) {
        case "members":
          void NiceModal.show(RoleMembersDialog, { role });
          break;
        case "add":
          void NiceModal.show(AddRoleMembersDialog, { role });
          break;
        case "remove":
          void NiceModal.show(RemoveRoleMemberDialog, { role, user: { ...USER, roles: [] } });
          break;
        case "delete":
          void NiceModal.show(DeleteRoleDialog, { role });
          break;
      }
    });
    await vi.waitFor(() => expect(document.body.textContent).toContain(name.en));
    const reads = kind === "members" || kind === "add" ? 1 : 0;
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(reads));
    await act(async () => {
      await i18n.loadLanguages("zh-CN");
      await i18n.changeLanguage("zh-CN");
    });
    expect(document.body.textContent).toContain(name["zh-CN"]);
    expect(document.querySelector("strong")).toBeNull();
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
