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

import type { TableAcknowledgement } from "#/components/tenon/tenon-table/hooks/use-table-actions.tsx";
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
  version: 0,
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
    version: 0,
    ...extra,
  };
}
const ALICE = user("21", "Alice");
const CAROL = user("23", "Carol");
const ADMIN = user("24", "Admin", { isSuperAdmin: true });
const MEMBER = user("25", "Existing member", {
  roles: [{ id: ROLE.id, key: ROLE.key, name: ROLE.name }],
});
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});
// Real API hooks cross the mocked HTTP boundary; the dialog opens through the route-level opener
// inside the signed-in layout's dialog provider.
async function renderDialog() {
  await page.viewport(1280, 900);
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
      me: { id: "019a17e4-3c4b-7000-8000-000000000001", isSuperAdmin: true },
      ability: defineAbilityFor(["role.read", "user.read"]),
    }),
    component: () => <DialogProvider>{null}</DialogProvider>,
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
const button = (name: string) => page.getByRole("button", { name, exact: true });
const candidate = (name: string) =>
  page.getByRole("checkbox", { name: new RegExp("^" + name + "(?: |$)") });

it("searches and pages candidates, keeps selections across pages and adds them once", async () => {
  const { history } = await renderDialog();
  let added: unknown;
  const { fetch, reads } = serve((input) => {
    added = input;
    return Response.json({ json: { roleId: ROLE.id } });
  });
  const trigger = document.createElement("button");
  document.body.append(trigger);
  const acknowledge = vi.fn<(value: TableAcknowledgement) => void>();
  void openAddDialog({ role: ROLE, onAcknowledged: acknowledge, returnFocus: () => trigger });
  await expect.element(candidate("Alice")).toBeVisible();
  // The super administrator and the existing member are not candidates.
  await expect.element(candidate("Admin")).not.toBeInTheDocument();
  await expect.element(candidate("Existing member")).not.toBeInTheDocument();
  await userEvent.click(candidate("Alice"));
  await userEvent.click(button("Next"));
  await expect.element(candidate("Carol")).toBeVisible();
  await userEvent.click(candidate("Carol"));
  await userEvent.fill(page.getByRole("textbox", { name: "Search name or email…" }), "car");
  await expect.poll(() => reads.at(-1)).toMatchObject({ page: 1, q: "car" });
  // Paging and searching stay in the dialog's own list state, and both choices stay selected.
  expect(history.location.href).toBe("/system/roles");
  expect(history.length).toBe(1);
  await expect.element(button("Remove Alice")).toBeVisible();
  await expect.element(button("Remove Carol")).toBeVisible();
  await userEvent.click(button("Add members"));
  await expect.poll(() => acknowledge).toHaveBeenCalledOnce();
  expect(acknowledge.mock.calls[0]?.[0].rowId).toBe(ROLE.id);
  expect(added).toStrictEqual({ roleId: ROLE.id, userIds: [ALICE.id, CAROL.id] });
  expect(
    fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("role/addMembers")),
  ).toHaveLength(1);
  await expect.poll(() => page.getByRole("dialog").query()).toBeNull();
  await expect.poll(() => document.activeElement).toBe(trigger);
});

it("keeps Next available on a page of excluded users and asks for a member on the labelled picker", async () => {
  await renderDialog();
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
  void openAddDialog({ role: ROLE });
  await expect.poll(() => document.body.textContent).toContain("No eligible users on this page");
  expect(button("Next").element().hasAttribute("disabled")).toBe(false);
  await userEvent.click(button("Next"));
  await expect.element(candidate("Carol")).toBeVisible();
  await userEvent.click(button("Add members"));
  // The native field wrapper/label has no role distinct from its labelled picker.
  const field = document.querySelector('[data-form-name="userIds"]');
  const group = page.getByRole("group", { name: "Members", exact: true }).element();
  await expect.poll(() => group.getAttribute("data-form-invalid")).toBe("true");
  expect(group?.getAttribute("aria-labelledby")).toBe(
    field?.querySelector("label")?.getAttribute("id"),
  );
  await expect.poll(() => document.activeElement).toBe(group);
  // Each choice keeps its own name rather than the group's.
  expect(candidate("Carol").element().getAttribute("aria-labelledby")).not.toBe(
    group?.getAttribute("aria-labelledby"),
  );
  await userEvent.click(candidate("Carol"));
  await expect.poll(() => group.getAttribute("data-form-invalid")).toBe("false");
  expect(fetch.mock.calls.every(([url]) => requestPath(url).endsWith("user/list"))).toBe(true);
});

it("reads the candidates again after a rejected add and keeps the dialog and its selection", async () => {
  await renderDialog();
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
  void openAddDialog({ role: ROLE, onAcknowledged: acknowledge });
  await expect.element(candidate("Alice")).toBeVisible();
  await userEvent.click(candidate("Alice"));
  const readsBefore = reads.length;
  await userEvent.click(button("Add members"));
  await expect.poll(() => reads.length).toBeGreaterThan(readsBefore);
  expect(acknowledge).not.toHaveBeenCalled();
  expect(page.getByRole("dialog").query()).not.toBeNull();
  await expect.element(button("Remove Alice")).toBeVisible();
  // The form-level summary slot has no named region.
  await expect
    .poll(() => document.querySelector('[data-slot="form-summary"]')?.textContent?.trim())
    .toBeTruthy();
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}

it("shows paused member reads without loading or empty conclusions", async () => {
  onlineManager.setOnline(false);
  await renderDialog();
  const transport = vi.spyOn(window, "fetch");
  void openAddDialog({ role: ROLE });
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

it("keeps the paused previous-candidate qualifier above an overflowing list", async () => {
  await renderDialog();
  const users = Array.from({ length: 20 }, (_, index) =>
    user(String(index + 30), `Candidate ${index}`),
  );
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
  void openAddDialog({ role: ROLE });
  await expect.poll(() => page.getByRole("checkbox").elements().length).toBe(20);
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
  const scrollbox = candidate("Candidate 0").element().closest("label")?.parentElement;
  if (!scrollbox) {
    throw new Error("Expected candidate list scrollbox");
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
