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
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { buildNavigation } from "#/lib/utils/navigation.util.ts";
import { getRouter } from "#/router.tsx";
import { Route } from "#/routes/_app/system/logs/audit/index.tsx";
import type {
  AuditLog,
  auditLogSearchConfig,
  AuditTarget,
  userSearchConfig,
} from "@tenon/contracts";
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
  target: { type: "user", name: "Ada", email: "ada@example.test", isDeleted: true },
  outcome: "success",
  errorCode: null,
  actorId: GRACE,
  actorName: "Grace",
  actorEmail: "grace@example.test",
  isActorDeleted: true,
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
  isActorDeleted: false,
  requestId: "request-create",
  details: { email: "taken@example.test" },
};
const ROLE_UPDATE: AuditLog = {
  ...DISABLE,
  id: "019a17e4-3c4b-7000-8000-000000000023",
  action: "role.update",
  targetType: "role",
  targetId: ROLE,
  target: { type: "role", key: "editors", name: { en: "Editors" }, isDeleted: false },
  isActorDeleted: false,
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
      version: 0,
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
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

// The table's desktop layout, with its column filters.
beforeEach(async () => {
  await page.viewport(1280, 800);
});
afterEach(() => {
  queryClient.clear();
  localStorage.clear();
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}

// The real page component, search validation and API hooks under an account with these grants.
async function renderPage({
  search = {},
  permissions = ["auditLog.read", "user.read"],
  items = PAGE.items,
  target = null,
}: {
  search?: Record<string, unknown>;
  permissions?: readonly Permission[];
  items?: readonly AuditLog[];
  // What the target condition's own read answers.
  target?: AuditTarget | null | Promise<AuditTarget | null>;
} = {}) {
  const requests: { path: string; input: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    const path = requestPath(url);
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    requests.push({ path, input });
    if (path.endsWith("/auditLog/getTarget")) {
      return Response.json({ json: await target });
    }
    return Response.json({
      json: path.endsWith("/user/list") ? USER_PAGE : { ...PAGE, items },
    });
  });
  const i18n = createI18n();
  await i18n.loadNamespaces("audit-log");
  const component = Route.options.component;
  if (!component) {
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
    path: "system/logs/audit",
    validateSearch: Route.options.validateSearch,
    component,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([app.addChildren([route])]),
    history: createMemoryHistory({
      initialEntries: [`/system/logs/audit${defaultStringifySearch(search)}`],
    }),
  });
  await router.load();
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect.element(page.getByText("Disable user", { exact: true })).toBeVisible();
  return { router, requests, unmount: screen.unmount };
}

// A record's row, found by its action.
function findRow(action: string) {
  return page.getByRole("row").filter({ hasText: action });
}
function cellTexts(row: Locator) {
  return row
    .getByRole("cell")
    .elements()
    .map((cell) => cell.textContent);
}
// The target condition chip holds its Clear button; the chip itself has no role or name.
const clearTarget = page.getByRole("button", { name: "Clear target condition" });
function targetChipText() {
  return clearTarget.element().parentElement?.textContent;
}

it("renders time, actor, action, target and outcome cells with localized failure reasons", async () => {
  const { requests } = await renderPage();
  expect(requests.filter(({ path }) => path.endsWith("/auditLog/list"))[0]?.input).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-occurredAt",
  });
  // Chromium exposes these header cells as plain cells of the header row.
  const headings = cellTexts(page.getByRole("rowgroup").first());
  for (const heading of ["Time", "Actor", "Action", "Target", "Outcome"]) {
    expect(headings.some((text) => text?.startsWith(heading))).toBe(true);
  }
  expect(headings.some((text) => text?.startsWith("Details"))).toBe(false);
  // The row's chevron is its only control: the action is plain text.
  const controls = page.getByRole("rowgroup").nth(1).getByRole("button").elements();
  expect(controls.map((button) => button.getAttribute("aria-label"))).toStrictEqual([
    "View details",
    "View details",
    "View details",
  ]);
  expect(controls.map((button) => button.getAttribute("aria-haspopup"))).toStrictEqual([
    "dialog",
    "dialog",
    "dialog",
  ]);
  const rows = page.getByRole("rowgroup").nth(1).getByRole("row");
  expect([0, 1, 2].map((index) => cellTexts(rows.nth(index))[2])).toStrictEqual([
    "Disable user",
    "Create user",
    "Edit role",
  ]);
  // Without an end pin the chevron column stays in normal flow.
  expect(
    getComputedStyle(findRow("Disable user").getByRole("cell").last().element()).position,
  ).not.toBe("sticky");
  await expect.element(page.getByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();

  const disabled = findRow("Disable user");
  // A time element has no role; its machine-readable value is in its datetime attribute.
  expect(disabled.element().querySelector("time")?.getAttribute("datetime")).toBe(
    DISABLE.occurredAt,
  );
  expect(cellTexts(disabled)).toContain("GraceDeletedgrace@example.test");
  expect(cellTexts(disabled)).toContain("User·AdaDeleted");
  expect(cellTexts(disabled)).toContain("Succeeded");
  await expect.element(disabled.getByTitle("Ada (ada@example.test)")).toBeInTheDocument();

  const failed = findRow("Create user");
  expect(cellTexts(failed)).toContain("Linlin@example.test");
  expect(cellTexts(failed)).toContain("User·Not created·taken@example.test");
  expect(cellTexts(failed)).toContain("FailedThis email address is already in use.");

  const role = findRow("Edit role");
  expect(cellTexts(role)).toContain("Role·Editors");
  await expect.element(role.getByTitle("Editors (editors)")).toBeInTheDocument();
});

it("fits the table card of a 1440px screen without horizontal scrolling, chevron included", async () => {
  // With the sidebar expanded, a 1440px screen leaves the table card 1110px wide.
  await page.viewport(1110, 800);
  await renderPage();
  const scroller = document.querySelector<HTMLElement>('[data-slot="table-container"]');
  if (!scroller) {
    throw new Error("Expected the table scroll container");
  }
  expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  const chevron = findRow("Disable user").getByRole("cell").last().element();
  expect(chevron.getBoundingClientRect().right).toBeLessThanOrEqual(
    scroller.getBoundingClientRect().right,
  );
});

it("titles each phone card with its action", async () => {
  await page.viewport(390, 800);
  await renderPage();
  expect(
    page
      .getByRole("article")
      .elements()
      .map(
        (card) => document.getElementById(card.getAttribute("aria-labelledby") ?? "")?.textContent,
      ),
  ).toStrictEqual(["Disable user", "Create user", "Edit role"]);
  expect(page.getByRole("table").query()).toBeNull();
});

it("marks the committed keyword in actor names and emails", async () => {
  const { requests } = await renderPage({ search: { q: "gra" } });
  expect(requests.find(({ path }) => path.endsWith("/auditLog/list"))?.input).toMatchObject({
    q: "gra",
  });
  expect(
    findRow("Disable user")
      .getByRole("mark")
      .elements()
      .map((mark) => mark.textContent),
  ).toStrictEqual(["Gra", "gra"]);
});

it("offers anonymous Actor selection to all log readers and named choices only with user read", async () => {
  const { requests, unmount } = await renderPage();
  await expect.element(page.getByRole("button", { name: /^Filter Actor/ })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
  await userEvent.click(page.getByRole("combobox", { name: "Actor" }));
  await expect
    .element(page.getByRole("option", { name: /^Ada Lovelace/ }))
    .toHaveTextContent("Ada Lovelaceada@example.testDeleted");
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
  await unmount();

  const hidden = await renderPage({ permissions: ["auditLog.read"] });
  await expect.element(page.getByRole("button", { name: /^Filter Actor/ })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: /^Filters/ }));
  await expect.element(page.getByRole("combobox", { name: "Actor" })).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Filters" })).toMatchTextContent("Actor");
  expect(hidden.requests.some(({ path }) => path.endsWith("/user/list"))).toBe(false);
});

it("opens the record Sheet from a row click and returns focus to the row's chevron on Escape", async () => {
  const { requests } = await renderPage();
  const chevron = findRow("Disable user").getByRole("button", { name: "View details" });
  const reads = requests.length;
  await userEvent.click(findRow("Disable user").getByRole("cell").nth(2));
  const sheet = page.getByRole("dialog");
  await expect.element(sheet.getByRole("heading", { level: 2 })).toHaveTextContent("Disable user");
  await expect
    .element(sheet.getByRole("list").first())
    .toMatchTextContent("AdaDeletedUser · ada@example.test");
  await expect.element(sheet).toMatchTextContent("DisabledNochanged toYes");
  // A time element has no role.
  expect(sheet.element().querySelector("time")?.textContent).toMatch(/\d{2}:\d{2}:15/);
  // Identifiers, IP and device wait in the collapsed Technical details, which the Sheet's own
  // tests open.
  await expect.element(sheet).not.toMatchTextContent("request-disable");
  expect(requests).toHaveLength(reads);
  // Focus enters the modal on Close as it opens, before Base UI hides the table.
  await expect.element(sheet.getByRole("button", { name: "Close details" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(chevron).toHaveFocus();
});

it("clears the target condition with its cursor position and keeps every other search choice", async () => {
  const { router, requests } = await renderPage({
    search: { targetId: ADA, after: "end-0", q: "gra", action: "user.disable", targetType: "user" },
    target: DISABLE.target,
  });
  const listInputs = () =>
    requests.filter(({ path }) => path.endsWith("/auditLog/list")).map(({ input }) => input);
  expect(listInputs()[0]).toMatchObject({ targetId: ADA, after: "end-0", q: "gra" });
  await expect.poll(targetChipText).toBe("Target:User·AdaDeleted");
  await userEvent.click(clearTarget);
  await expect
    .poll(() => ({ ...router.state.location.search }))
    .toStrictEqual({ q: "gra", action: "user.disable", targetType: "user" });
  await expect.poll(() => listInputs().at(-1)).not.toHaveProperty("targetId");
  expect(listInputs().at(-1)).not.toHaveProperty("after");
  expect(listInputs().at(-1)).toMatchObject({ q: "gra" });
  await expect.element(clearTarget).not.toBeInTheDocument();
  await expect.element(page.getByRole("group", { name: "Operation log" })).toHaveFocus();
});

it("names an unresolved target as missing and an unresolved target condition by a short ID", async () => {
  const missing = "019a17e4-3c4b-7000-8000-0000deadbeef";
  const unresolved: AuditLog = {
    ...ROLE_UPDATE,
    id: "019a17e4-3c4b-7000-8000-000000000024",
    targetId: missing,
    target: null,
  };

  await renderPage({ search: { targetId: missing }, items: [...PAGE.items, unresolved] });
  const row = findRow("Edit role").nth(1);
  expect(cellTexts(row)).toContain("Role no longer exists·…deadbeef");
  await expect.element(row.getByTitle(missing)).toHaveTextContent("…deadbeef");
  await expect.poll(targetChipText).toBe("Target:…deadbeef");
});

// A role's scope can contain only user records that changed its members; none names the role as its target.
it("shows the scoped ID until its own name arrives, even without a matching row", async () => {
  const { promise, resolve } = Promise.withResolvers<AuditTarget | null>();
  const { requests } = await renderPage({
    search: { targetId: ROLE },
    items: [DISABLE],
    target: promise,
  });
  const shortId = page.getByTitle(ROLE);
  await expect.element(shortId).toBeVisible();
  await expect.element(shortId).toHaveTextContent("…0000d0d4");
  resolve(ROLE_UPDATE.target);
  await expect.poll(targetChipText).toBe("Target:Role·Editors");
  expect(requests.filter(({ path }) => path.endsWith("/auditLog/getTarget"))).toStrictEqual([
    { path: expect.any(String), input: { targetId: ROLE } },
  ]);
});

it("names a test email's recipient as its target", async () => {
  const testSend: AuditLog = {
    ...DISABLE,
    id: "019a17e4-3c4b-7000-8000-000000000025",
    action: "email.sendTest",
    targetType: "email",
    targetId: null,
    target: null,
    isActorDeleted: false,
    details: { recipient: "delivered@resend.dev", locale: "en" },
  };
  await renderPage({ items: [...PAGE.items, testSend] });
  const row = findRow("Send test email");
  expect(cellTexts(row)).toContain("Email·delivered@resend.dev");
});

it("lists each log page under Logs in System after Roles, then Email templates, only for accounts that may read them", () => {
  const routes = Object.values(getRouter().routesById);
  const systemItems = (permissions: readonly Permission[]) =>
    buildNavigation(routes, defineAbilityFor(permissions))
      .find((section) => section.id === "system")
      ?.items.map((item) => ({ to: item.to, children: item.children.map((child) => child.to) }));
  const logs = { to: "/system/logs", children: ["/system/logs/audit/"] };
  expect(systemItems(["user.read", "role.read", "auditLog.read"])).toStrictEqual([
    { to: "/system/users/", children: [] },
    { to: "/system/roles/", children: [] },
    logs,
  ]);
  expect(systemItems(["auditLog.read"])).toStrictEqual([logs]);
  const emailTemplates = { to: "/system/email-templates", children: [] };
  expect(systemItems(["email.read"])).toStrictEqual([
    { to: "/system/logs", children: ["/system/logs/email-delivery/"] },
    emailTemplates,
  ]);
  expect(systemItems(["auditLog.read", "email.read"])).toStrictEqual([
    { to: "/system/logs", children: ["/system/logs/audit/", "/system/logs/email-delivery/"] },
    emailTemplates,
  ]);
  expect(systemItems(["user.read", "role.read"])).toStrictEqual([
    { to: "/system/users/", children: [] },
    { to: "/system/roles/", children: [] },
  ]);
});

it("offers and applies anonymous-only Actor selection without a user-list request", async () => {
  const { requests, router } = await renderPage({ permissions: ["auditLog.read"] });
  await userEvent.click(page.getByRole("button", { name: /^Filter Actor/ }));
  // The column filter's reference picker, a combobox that opens a searchable list.
  const picker = page
    .getByRole("dialog", { name: "Actor" })
    .getByRole("combobox", { name: /^Actor/ });
  await userEvent.click(picker);
  const anonymous = page.getByRole("option").first();
  await expect.element(anonymous).toMatchTextContent("Not signed in");
  await userEvent.click(anonymous);
  await expect.element(picker).toMatchTextContent("Not signed in");
  // Escape closes the picker's list and leaves the filter open.
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("button", { name: "Apply", exact: true }));
  await expect.poll(() => router.state.location.search).toMatchObject({ actorId: "@null" });
  expect(requests.at(-1)?.input.filter).toStrictEqual({
    combinator: "and",
    rules: [{ field: "actorId", operator: "null" }],
  });
  expect(requests.some(({ path }) => path.endsWith("/user/list"))).toBe(false);
});

it("groups every action choice by Sign-in & security, User management, Role management and Email", async () => {
  await renderPage();
  await userEvent.click(page.getByRole("button", { name: /^Filter Action/ }));
  const menu = page.getByRole("menu");
  await expect.element(menu).toMatchTextContent("Sign-in & security");
  await expect.element(menu).toMatchTextContent("User management");
  await expect.element(menu).toMatchTextContent("Role management");
  await expect.element(menu).toMatchTextContent("Send test email");
  expect(menu.getByRole("menuitemcheckbox").elements()).toHaveLength(31);
  await expect.element(menu).toMatchTextContent("Undo user deletion");
  await expect.element(menu).toMatchTextContent("Undo role deletion");
  await expect.element(menu).toMatchTextContent("Send welcome email");
  await expect.element(menu).toMatchTextContent("Enable two-factor authentication");
  await expect.element(menu).toMatchTextContent("Disable two-factor authentication");
  await expect.element(menu).toMatchTextContent("Regenerate backup codes");
  await expect.element(menu).toMatchTextContent("Add authenticator");
  await expect.element(menu).toMatchTextContent("Add passkey");
  await expect.element(menu).toMatchTextContent("Remove passkey");
});
