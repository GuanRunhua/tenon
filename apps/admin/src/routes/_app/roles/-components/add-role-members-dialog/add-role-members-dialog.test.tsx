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

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { createDialogOpener } from "#/routes/_app/-factories/dialog-opener.factory.tsx";
import type { Role } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import { TENON_ERRORS } from "@tenon/exceptions";

import { AddRoleMembersDialog } from "./add-role-members-dialog.tsx";

const openAddDialog = createDialogOpener(AddRoleMembersDialog);
const ROLE: Role = {
  id: "019a17e4-3c4b-7000-8000-000000000010",
  key: "readers",
  name: { en: "Readers" },
  status: "active",
  permissions: [],
  memberCount: 1,
  createdAt: "2026-10-01T00:00:00Z",
};
// Eligible users and the ones this page's candidates leave out: a super administrator and an
// existing member.
function user(id: string, name: string, extra: object = {}) {
  return {
    id: `019a17e4-3c4b-7000-8000-0000000000${id}`,
    name,
    email: `${name.toLowerCase().replaceAll(" ", ".")}@example.test`,
    status: "active",
    isSuperAdmin: false,
    twoFactorEnabled: false,
    roles: [],
    lastSignInAt: null,
    createdAt: "2026-10-01T00:00:00Z",
    ...extra,
  };
}
const ALICE = user("21", "Alice");
const CAROL = user("23", "Carol");
const ADMIN = user("24", "Admin", { isSuperAdmin: true });
const MEMBER = user("25", "Existing member", {
  roles: [{ id: ROLE.id, key: ROLE.key, name: ROLE.name }],
});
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
// Real API hooks cross the mocked HTTP boundary; the dialog opens through the route-level opener
// inside the signed-in layout's dialog provider.
async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const i18n = createI18n();
  await i18n.loadNamespaces(["role", "user"]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { isSuperAdmin: true },
      ability: defineAbilityFor(["role.read", "user.read"]),
    }),
    component: () => <DialogProvider>{null}</DialogProvider>,
  });
  const roles = createRoute({ getParentRoute: () => app, path: "roles" });
  const history = createMemoryHistory({ initialEntries: ["/roles"] });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([roles])]),
    history,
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
  return { history };
}
// Answers the user list by page and keyword, and the add with the given response.
function serve(answerAdd: (input: unknown) => Response) {
  const reads: { page: number; q?: string }[] = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null")?.json;
    if (requestPath(url).endsWith("role/addMembers")) {
      return answerAdd(input);
    }
    if (!requestPath(url).endsWith("user/list")) {
      return Response.json({ json: null });
    }
    reads.push(input);
    const pages = input.q ? [[CAROL]] : [[ADMIN, MEMBER, ALICE], [CAROL]];
    return Response.json({
      json: {
        items: pages[input.page - 1] ?? [],
        pagination: {
          page: input.page,
          pageSize: 20,
          total: 21 * pages.length,
          pageCount: pages.length,
          hasNextPage: input.page < pages.length,
          hasPreviousPage: input.page > 1,
        },
      },
    });
  });
  return { fetch, reads };
}
function button(label: string) {
  const result = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!result) {
    throw new Error(`Expected ${label}`);
  }
  return result;
}
function candidate(name: string) {
  return document.querySelector<HTMLElement>(`[role="checkbox"][aria-label="${name}"]`);
}
async function search(value: string) {
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Search name or email…"]',
  );
  if (!input) {
    throw new Error("Expected user search");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("searches and pages candidates, keeps selections across pages and adds them once", async () => {
  const { history } = await mount();
  let added: unknown;
  const { fetch, reads } = serve((input) => {
    added = input;
    return Response.json({ json: { roleId: ROLE.id } });
  });
  const trigger = document.createElement("button");
  document.body.append(trigger);
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openAddDialog({ role: ROLE, onAcknowledged: acknowledge, returnFocus: () => trigger });
  });
  await vi.waitFor(() => expect(candidate("Alice")).not.toBeNull());
  // The super administrator and the existing member are not candidates.
  expect(candidate("Admin")).toBeNull();
  expect(candidate("Existing member")).toBeNull();
  await act(async () => candidate("Alice")?.click());
  await act(async () => button("Next").click());
  await vi.waitFor(() => expect(candidate("Carol")).not.toBeNull());
  await act(async () => candidate("Carol")?.click());
  await search("car");
  await vi.waitFor(() => expect(reads.at(-1)).toMatchObject({ page: 1, q: "car" }));
  // Paging and searching stay in the dialog's own list state, and both choices stay selected.
  expect(history.location.href).toBe("/roles");
  expect(history.length).toBe(1);
  expect(button("Remove Alice")).toBeDefined();
  expect(button("Remove Carol")).toBeDefined();
  await act(async () => button("Add members").click());
  await vi.waitFor(() => expect(acknowledge).toHaveBeenCalledOnce());
  expect(acknowledge.mock.calls[0]?.[0].rowId).toBe(ROLE.id);
  expect(added).toStrictEqual({ roleId: ROLE.id, userIds: [ALICE.id, CAROL.id] });
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("role/addMembers")),
  ).toHaveLength(1);
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("keeps Next available on a page of excluded users and asks for a member on the labelled picker", async () => {
  await mount();
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    return Response.json({
      json: {
        items: input.page === 1 ? [ADMIN, MEMBER] : [CAROL],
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
    void openAddDialog({ role: ROLE });
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("No eligible users on this page"),
  );
  expect(button("Next").disabled).toBe(false);
  await act(async () => button("Next").click());
  await vi.waitFor(() => expect(candidate("Carol")).not.toBeNull());
  await act(async () => button("Add members").click());
  const field = document.querySelector('[data-form-name="userIds"]');
  const group = field?.querySelector<HTMLElement>("[role=group]");
  await vi.waitFor(() => expect(group?.dataset.formInvalid).toBe("true"));
  expect(group?.getAttribute("aria-labelledby")).toBe(
    field?.querySelector("label")?.getAttribute("id"),
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(group));
  // Each choice keeps its own name rather than the group's.
  expect(candidate("Carol")?.getAttribute("aria-labelledby")).not.toBe(
    group?.getAttribute("aria-labelledby"),
  );
  await act(async () => candidate("Carol")?.click());
  await vi.waitFor(() => expect(group?.dataset.formInvalid).toBe("false"));
  expect(fetch.mock.calls.every(([url]) => requestPath(url).endsWith("user/list"))).toBe(true);
});

it("reads the candidates again after a rejected add and keeps the dialog and its selection", async () => {
  await mount();
  const { reads } = serve(() =>
    Response.json(
      {
        json: {
          defined: true,
          code: "ROLE_STATE_CONFLICT",
          message: TENON_ERRORS.ROLE_STATE_CONFLICT.message,
          data: { tenon: TENON_ERRORS.ROLE_STATE_CONFLICT },
        },
      },
      { status: 409 },
    ),
  );
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  await act(async () => {
    void openAddDialog({ role: ROLE, onAcknowledged: acknowledge });
  });
  await vi.waitFor(() => expect(candidate("Alice")).not.toBeNull());
  await act(async () => candidate("Alice")?.click());
  const readsBefore = reads.length;
  await act(async () => button("Add members").click());
  await vi.waitFor(() => expect(reads.length).toBeGreaterThan(readsBefore));
  expect(acknowledge).not.toHaveBeenCalled();
  expect(document.querySelector("[role=dialog]")).not.toBeNull();
  expect(button("Remove Alice")).toBeDefined();
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).not.toBe("");
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
