// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import { getRouter } from "#/router.tsx";
import { Route } from "#/routes/_app/audit-logs/index.tsx";
import type { AuditLog, auditLogSearchConfig, userSearchConfig } from "@tenon/contracts";
import { defineAbilityFor } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import { USER_STATUSES } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

const OWNER = "019a17e4-3c4b-7000-8000-000000000001";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const LIN = "019a17e4-3c4b-7000-8000-00000000c0c3";
const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const ROLE = "019a17e4-3c4b-7000-8000-00000000d0d4";
const DISABLE: AuditLog = {
  id: "019a17e4-3c4b-7000-8000-000000000021",
  occurredAt: "2026-10-11T08:30:15.000Z",
  action: "user.disable",
  targetType: "user",
  targetId: ADA,
  target: { type: "user", name: "Ada", email: "ada@example.test", deleted: true },
  outcome: "success",
  errorCode: null,
  actorId: GRACE,
  actorName: "Grace",
  actorEmail: "grace@example.test",
  actorDeleted: true,
  requestId: "request-disable",
  ipAddress: "203.0.113.7",
  userAgent: "Mozilla/5.0 Fixture",
  details: { changes: { disabled: { from: false, to: true } } },
  references: { users: [], roles: [] },
};
const FAILED_CREATE: AuditLog = {
  ...DISABLE,
  id: "019a17e4-3c4b-7000-8000-000000000022",
  action: "user.create",
  targetId: null,
  target: null,
  outcome: "failure",
  errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
  actorId: LIN,
  actorName: "Lin",
  actorEmail: "lin@example.test",
  actorDeleted: false,
  requestId: "request-create",
  details: { email: "taken@example.test" },
};
const ROLE_UPDATE: AuditLog = {
  ...DISABLE,
  id: "019a17e4-3c4b-7000-8000-000000000023",
  action: "role.update",
  targetType: "role",
  targetId: ROLE,
  target: { type: "role", key: "editors", name: { en: "Editors" }, deleted: false },
  actorDeleted: false,
  requestId: "request-role",
  details: { changes: { "name.en": { from: "Writers", to: "Editors" } } },
};
const PAGE: z.output<typeof auditLogSearchConfig.cursorOutput> = {
  items: [DISABLE, FAILED_CREATE, ROLE_UPDATE],
  pagination: {
    pageSize: 20,
    hasNextPage: true,
    hasPreviousPage: false,
    startCursor: "start-1",
    endCursor: "end-1",
  },
};
const USER_PAGE: z.output<typeof userSearchConfig.offsetOutput> = {
  items: [
    {
      id: ADA,
      name: "Ada Lovelace",
      email: "ada@example.test",
      status: "deleted",
      isSuperAdmin: false,
      twoFactorEnabled: false,
      roles: [],
      lastSignInAt: null,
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
};
// Select triggers are comboboxes too; only the reference picker opens a dialog popup.
const PICKER = 'button[role="combobox"][aria-haspopup="dialog"]';
let root: Root | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}

// The real page component, search validation and API hooks under an account with these grants.
async function mountPage({
  search = {},
  permissions = ["auditLog.read", "user.read"],
  items = PAGE.items,
}: {
  search?: Record<string, unknown>;
  permissions?: readonly Permission[];
  items?: readonly AuditLog[];
} = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const requests: { path: string; input: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = requestPath(url);
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    requests.push({ path, input });
    return Response.json({
      json: path.endsWith("/user/list") ? USER_PAGE : { ...PAGE, items },
    });
  });
  const i18n = createI18n();
  await i18n.loadNamespaces("audit-log");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  const page = Route.options.component;
  if (!page) {
    throw new Error("Expected the operation-log page component");
  }
  const rootRoute = createRootRoute();
  const app = createRoute({
    getParentRoute: () => rootRoute,
    id: "_app",
    beforeLoad: () => ({
      me: { id: OWNER, isSuperAdmin: false },
      ability: defineAbilityFor(permissions),
    }),
    component: Outlet,
  });
  const route = createRoute({
    getParentRoute: () => app,
    path: "audit-logs",
    validateSearch: Route.options.validateSearch,
    component: page,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([route])]),
    history: createMemoryHistory({
      initialEntries: [`/audit-logs${defaultStringifySearch(search)}`],
    }),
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
  await vi.waitFor(() => expect(container.querySelector("tbody")?.textContent).toContain("Grace"));
  return { container, router, requests };
}

function findRow(container: HTMLElement, recordId: string) {
  const row = container
    .querySelector(`tbody button[data-row-action-id="${recordId}"]`)
    ?.closest("tr");
  if (!row) {
    throw new Error(`Expected the row of ${recordId}`);
  }
  return row;
}

it("renders time, actor, action, target and outcome cells with localized failure reasons", async () => {
  const { container, requests } = await mountPage();
  expect(requests.filter(({ path }) => path.endsWith("/auditLog/list"))[0]?.input).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-occurredAt",
  });
  const headings = [...container.querySelectorAll("thead th")].map((cell) => cell.textContent);
  for (const heading of ["Time", "Actor", "Action", "Target", "Outcome"]) {
    expect(headings.some((text) => text?.startsWith(heading))).toBe(true);
  }
  const buttons = [...container.querySelectorAll('tbody button[aria-haspopup="dialog"]')];
  expect(buttons.map((button) => button.textContent)).toStrictEqual([
    "Disable user",
    "Create user",
    "Edit role",
  ]);
  expect(container.querySelector('[aria-label^="Actions for"]')).toBeNull();

  const disabled = findRow(container, DISABLE.id);
  const disabledCells = [...disabled.querySelectorAll("td")].map((cell) => cell.textContent);
  expect(disabled.querySelector("time")?.getAttribute("datetime")).toBe(DISABLE.occurredAt);
  expect(disabledCells).toContain("GraceDeletedgrace@example.test");
  expect(disabledCells).toContain("User·AdaDeleted");
  expect(disabledCells).toContain("Succeeded");
  expect(disabled.querySelector('[title="Ada (ada@example.test)"]')).not.toBeNull();

  const failed = findRow(container, FAILED_CREATE.id);
  const failedCells = [...failed.querySelectorAll("td")].map((cell) => cell.textContent);
  expect(failedCells).toContain("Linlin@example.test");
  expect(failedCells).toContain("User·Not created·taken@example.test");
  expect(failedCells).toContain("FailedThis email address is already in use.");

  const role = findRow(container, ROLE_UPDATE.id);
  expect([...role.querySelectorAll("td")].map((cell) => cell.textContent)).toContain(
    "Role·Editors",
  );
  expect(role.querySelector('[title="Editors (editors)"]')).not.toBeNull();
});

it("marks the committed keyword in actor names and emails", async () => {
  const { container, requests } = await mountPage({ search: { q: "gra" } });
  expect(requests.find(({ path }) => path.endsWith("/auditLog/list"))?.input).toMatchObject({
    q: "gra",
  });
  const row = findRow(container, DISABLE.id);
  expect([...row.querySelectorAll("mark")].map((mark) => mark.textContent)).toStrictEqual([
    "Gra",
    "gra",
  ]);
});

it("offers anonymous Actor selection to all log readers and named choices only with user read", async () => {
  const { container, requests } = await mountPage();
  expect(container.querySelector('th button[aria-label^="Filter Actor"]')).not.toBeNull();
  const toggle = container.querySelector<HTMLButtonElement>('button[aria-label^="Filters"]');
  await act(async () => toggle?.click());
  const trigger = [...container.querySelectorAll<HTMLInputElement>('input[role="combobox"]')].find(
    (input) =>
      input.labels?.[0]?.textContent?.replaceAll("\u2060", "").replace(/:$/, "") === "Actor",
  );
  expect(trigger).not.toBeNull();
  await act(async () => {
    trigger?.focus();
    trigger?.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
    );
  });
  await vi.waitFor(() => {
    const option = [...document.querySelectorAll('[role="option"]')].find((item) =>
      item.textContent?.startsWith("Ada Lovelace"),
    );
    expect(option?.textContent).toBe("Ada Lovelaceada@example.testDeleted");
  });
  expect(requests.find(({ path }) => path.endsWith("/user/list"))?.input).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 20,
    sort: "-createdAt",
    filter: {
      combinator: "and",
      rules: [{ field: "status", operator: "in", value: [...USER_STATUSES] }],
    },
  });
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();

  const hidden = await mountPage({ permissions: ["auditLog.read"] });
  expect(hidden.container.querySelector('th button[aria-label^="Filter Actor"]')).not.toBeNull();
  const hiddenToggle = hidden.container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Filters"]',
  );
  await act(async () => hiddenToggle?.click());
  expect(hidden.container.querySelector('input[role="combobox"]')).not.toBeNull();
  expect(hidden.container.querySelector('section[aria-label="Filters"]')?.textContent).toContain(
    "Actor",
  );
  expect(hidden.requests.some(({ path }) => path.endsWith("/user/list"))).toBe(false);
});

it("opens the record Sheet from its action button and returns focus there on Escape", async () => {
  const { container, requests } = await mountPage();
  const trigger = container.querySelector<HTMLButtonElement>(
    `tbody button[data-row-action-id="${DISABLE.id}"]`,
  );
  const reads = requests.length;
  await act(async () => trigger?.click());
  const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
  expect(sheet?.classList.contains("detail-sheet")).toBe(true);
  expect(sheet?.querySelector("h2")?.textContent).toBe("Disable user");
  expect(sheet?.querySelector("ol")?.textContent).toContain("AdaDeletedUser · ada@example.test");
  expect(sheet?.textContent).toContain("DisabledNochanged toYes");
  expect(sheet?.querySelector("time")?.textContent).toMatch(/\d{2}:\d{2}:15/);
  // Identifiers, IP and device wait in the collapsed Technical details, which the Sheet's own
  // tests open.
  expect(sheet?.textContent).not.toContain("request-disable");
  expect(requests).toHaveLength(reads);
  // Focus enters the modal on Close as it opens, before Base UI hides the table.
  expect(document.activeElement).toBe(sheet?.querySelector('[aria-label="Close details"]'));
  await act(async () =>
    sheet?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("clears the target condition with its cursor position and keeps every other search choice", async () => {
  const { container, router, requests } = await mountPage({
    search: { targetId: ADA, after: "end-0", q: "gra", action: "user.disable", targetType: "user" },
  });
  const listInputs = () =>
    requests.filter(({ path }) => path.endsWith("/auditLog/list")).map(({ input }) => input);
  expect(listInputs()[0]).toMatchObject({ targetId: ADA, after: "end-0", q: "gra" });
  const scope = container.querySelector(
    'button[aria-label="Clear target condition"]',
  )?.parentElement;
  expect(scope?.textContent).toBe("Target:User·AdaDeleted");
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('button[aria-label="Clear target condition"]')
      ?.click(),
  );
  await vi.waitFor(() =>
    expect({ ...router.state.location.search }).toStrictEqual({
      q: "gra",
      action: "user.disable",
      targetType: "user",
    }),
  );
  await vi.waitFor(() => expect(listInputs().at(-1)).not.toHaveProperty("targetId"));
  expect(listInputs().at(-1)).not.toHaveProperty("after");
  expect(listInputs().at(-1)).toMatchObject({ q: "gra" });
  expect(container.querySelector('button[aria-label="Clear target condition"]')).toBeNull();
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(
      container.querySelector('div[tabindex="-1"][aria-label="Operation log"]'),
    ),
  );
});

it("names an unresolved target as missing and an unlisted target condition by a short ID", async () => {
  const missing = "019a17e4-3c4b-7000-8000-0000deadbeef";
  const unlisted = "019a17e4-3c4b-7000-8000-0000feedface";
  const unresolved: AuditLog = {
    ...ROLE_UPDATE,
    id: "019a17e4-3c4b-7000-8000-000000000024",
    targetId: missing,
    target: null,
  };
  // The target condition chip around its Clear button.
  const findScope = (container: HTMLElement) =>
    container.querySelector('button[aria-label="Clear target condition"]')?.parentElement;

  const listed = await mountPage({
    search: { targetId: missing },
    items: [...PAGE.items, unresolved],
  });
  const row = findRow(listed.container, unresolved.id);
  expect([...row.querySelectorAll("td")].map((cell) => cell.textContent)).toContain(
    "Role no longer exists·…deadbeef",
  );
  expect(row.querySelector(`[title="${missing}"]`)?.textContent).toBe("…deadbeef");
  expect(findScope(listed.container)?.textContent).toBe("Target:Role no longer exists·…deadbeef");
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();

  const { container } = await mountPage({
    search: { targetId: unlisted },
    items: [...PAGE.items, unresolved],
  });
  const scope = findScope(container);
  expect(scope?.textContent).toBe("Target:…feedface");
  expect(scope?.querySelector(`[title="${unlisted}"]`)).not.toBeNull();
});

it("lists the page in System after Roles only for accounts that may read the log", () => {
  const routes = Object.values(getRouter().routesById);
  const systemItems = (permissions: readonly Permission[]) =>
    buildNavigation(routes, defineAbilityFor(permissions))
      .find((section) => section.id === "system")
      ?.items.map((item) => item.to);
  expect(systemItems(["user.read", "role.read", "auditLog.read"])).toStrictEqual([
    "/users/",
    "/roles/",
    "/audit-logs/",
  ]);
  expect(systemItems(["auditLog.read"])).toStrictEqual(["/audit-logs/"]);
  expect(systemItems(["user.read", "role.read"])).toStrictEqual(["/users/", "/roles/"]);
});

it("offers and applies anonymous-only Actor selection without a user-list request", async () => {
  const { container, requests, router } = await mountPage({ permissions: ["auditLog.read"] });
  await act(async () =>
    container.querySelector<HTMLButtonElement>('th button[aria-label^="Filter Actor"]')?.click(),
  );
  const picker = document.querySelector<HTMLButtonElement>(PICKER);
  await act(async () => picker?.click());
  await vi.waitFor(() =>
    expect(document.querySelector('[role="option"]')?.textContent).toContain("Not signed in"),
  );
  await act(async () => document.querySelector<HTMLElement>('[role="option"]')?.click());
  await vi.waitFor(() => expect(picker?.textContent).toContain("Not signed in"));
  const search = document.querySelector<HTMLInputElement>('input[aria-label="Search Actor"]');
  await act(async () =>
    search?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  const apply = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => node.textContent === "Apply",
  );
  await act(async () => apply?.click());
  await vi.waitFor(() => expect(router.state.location.search).toMatchObject({ actorId: "@null" }));
  expect(requests.at(-1)?.input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "null" }],
  });
  expect(requests.some(({ path }) => path.endsWith("/user/list"))).toBe(false);
});
it("groups every action choice by Sign-in & security, User management and Role management", async () => {
  const { container } = await mountPage();
  await act(async () =>
    container.querySelector<HTMLButtonElement>('th button[aria-label^="Filter Action"]')?.click(),
  );
  const menu = document.querySelector('[role="menu"]');
  expect(menu?.textContent).toContain("Sign-in & security");
  expect(menu?.textContent).toContain("User management");
  expect(menu?.textContent).toContain("Role management");
  expect(menu?.querySelectorAll('[role="menuitemcheckbox"]')).toHaveLength(28);
  expect(menu?.textContent).toContain("Enable two-factor authentication");
  expect(menu?.textContent).toContain("Disable two-factor authentication");
  expect(menu?.textContent).toContain("Regenerate backup codes");
  expect(menu?.textContent).toContain("Add authenticator");
  expect(menu?.textContent).toContain("Add passkey");
  expect(menu?.textContent).toContain("Remove passkey");
});
