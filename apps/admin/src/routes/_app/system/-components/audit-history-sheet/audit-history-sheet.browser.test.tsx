import NiceModal from "@ebay/nice-modal-react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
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
import { getErrorCodeMessageKey } from "#/lib/utils/error-message.util.ts";
import { DialogProvider } from "#/routes/_app/-components/dialog-provider/dialog-provider.tsx";
import { AuditHistorySheet } from "#/routes/_app/system/-components/audit-history-sheet/audit-history-sheet.tsx";
import type { AuditHistoryTarget } from "#/routes/_app/system/-components/audit-history-sheet/types/audit-history-target.types.ts";
import type { AuditLog, auditLogSearchConfig } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

const ZHANG = "019a17e4-3c4b-7000-8000-000000000a01";
const ZHAO = "019a17e4-3c4b-7000-8000-000000000a02";
const ZHOU = "019a17e4-3c4b-7000-8000-000000000a03";
const WU = "019a17e4-3c4b-7000-8000-000000000a04";
const EDITOR = "019a17e4-3c4b-7000-8000-000000000b01";
const AUDITOR = "019a17e4-3c4b-7000-8000-000000000b02";
const USER: AuditHistoryTarget = {
  type: "user",
  id: ZHANG,
  name: "Zhang San",
  email: "zhang@example.test",
};
const ROLE: AuditHistoryTarget = {
  type: "role",
  id: EDITOR,
  name: { en: "Editor", "zh-CN": "编辑" },
  key: "editor",
};
const ROLES = [
  { key: "editor", name: { en: "Editor", "zh-CN": "编辑" }, isDeleted: false },
  { key: "auditor", name: { en: "Auditor", "zh-CN": "审计员" }, isDeleted: false },
  { key: "viewer", name: { en: "Viewer", "zh-CN": "查看者" }, isDeleted: false },
];
const BASE: AuditLog = {
  id: "019a17e4-3c4b-7000-8000-000000000c00",
  occurredAt: at(3, 10, 42),
  action: "user.update",
  targetType: "user",
  targetId: ZHANG,
  target: { type: "user", name: "Zhang San", email: "zhang@example.test", isDeleted: false },
  outcome: "success",
  errorCode: null,
  actorId: ZHAO,
  actorName: "Li Si",
  actorEmail: "li@example.test",
  isActorDeleted: false,
  requestId: "request",
  ipAddress: null,
  userAgent: null,
  details: {},
  references: { users: [], roles: [] },
};
const EDITOR_TARGET = {
  type: "role",
  key: "editor",
  name: { en: "Editor", "zh-CN": "编辑" },
  isDeleted: false,
} as const;
// Zhang San's history: records stored on Zhang San and on the roles naming them, newest first.
const USER_ITEMS: AuditLog[] = [
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c01",
    action: "role.addMembers",
    targetType: "role",
    targetId: EDITOR,
    target: EDITOR_TARGET,
    details: { addedUserIds: [ZHANG, ZHAO] },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c02",
    occurredAt: at(3, 10, 17),
    action: "user.setRoles",
    actorName: "Wang Wu",
    details: { changes: { roles: { from: ["viewer"], to: ["auditor", "editor"] } } },
    references: { users: [], roles: ROLES },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c03",
    occurredAt: at(3, 10, 15),
    action: "user.setRoles",
    actorName: "Wang Wu",
    outcome: "failure",
    errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c04",
    occurredAt: at(2, 16, 8),
    action: "role.removeMember",
    targetType: "role",
    targetId: AUDITOR,
    target: { ...EDITOR_TARGET, key: "auditor", name: { en: "Auditor" } },
    details: { removedUserIds: [ZHANG] },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c05",
    occurredAt: at(2, 12, 5),
    action: "user.enableTwoFactor",
    actorName: "Zhang San",
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c06",
    occurredAt: at(-5, 14, 5),
    details: { changes: { name: { from: "Zhang", to: "Zhang San" } } },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000c07",
    occurredAt: new Date(2025, 10, 20, 9, 0).toISOString(),
    action: "user.delete",
    details: { changes: { deleted: { from: false, to: true } } },
  },
];
// The Editor role's history: its own records and the users' records that changed its assignment.
const ROLE_ITEMS: AuditLog[] = [
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000d01",
    action: "user.setRoles",
    targetId: ZHOU,
    target: { type: "user", name: "Zhou Ba", email: "zhou@example.test", isDeleted: false },
    details: { changes: { roles: { from: ["viewer"], to: ["viewer", "editor"] } } },
    references: { users: [], roles: ROLES },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000d02",
    occurredAt: at(3, 10, 0),
    action: "user.delete",
    targetId: WU,
    target: { type: "user", name: "Wu Jiu", email: "wu@example.test", isDeleted: true },
    details: {
      changes: { deleted: { from: false, to: true }, roles: { from: ["editor"], to: [] } },
    },
    references: { users: [], roles: ROLES },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000d03",
    occurredAt: at(3, 9, 0),
    action: "role.addMembers",
    targetType: "role",
    targetId: EDITOR,
    target: EDITOR_TARGET,
    details: { addedUserIds: [ZHANG, ZHAO] },
    references: {
      users: [
        { id: ZHANG, name: "Zhang San", email: "zhang@example.test", isDeleted: false },
        { id: ZHAO, name: "Zhao Liu", email: "zhao@example.test", isDeleted: false },
      ],
      roles: [],
    },
  },
  {
    ...BASE,
    id: "019a17e4-3c4b-7000-8000-000000000d04",
    occurredAt: at(3, 8, 0),
    action: "role.update",
    targetType: "role",
    targetId: EDITOR,
    target: EDITOR_TARGET,
    details: { changes: { permissions: { from: ["user.read"], to: [] } } },
  },
];
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0));
  await page.viewport(1280, 800);
});
afterEach(() => {
  queryClient.clear();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// A local time on a day of December 2026, which the fake clock makes the current month.
function at(day: number, hours: number, minutes: number) {
  return new Date(2026, 11, day, hours, minutes).toISOString();
}

// A list page opening the drawer through the application's modal provider, beside a stand-in
// operation log page that records the address it was opened with.
async function renderDrawer({
  target,
  items,
  hasNextPage = false,
  language = "en",
  failFirst = false,
}: {
  target: AuditHistoryTarget;
  items: readonly AuditLog[];
  hasNextPage?: boolean;
  language?: string;
  // The first read fails as a lost connection; later reads answer.
  failFirst?: boolean;
}) {
  const page_: z.output<typeof auditLogSearchConfig.cursorOutput> = {
    items: [...items],
    pagination: {
      pageSize: 50,
      hasNextPage,
      hasPreviousPage: false,
      startCursor: "start",
      endCursor: "end",
    },
  };
  const requests: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    requests.push(JSON.parse(typeof options?.body === "string" ? options.body : "null").json);
    if (failFirst && requests.length === 1) {
      throw new TypeError("Failed to fetch");
    }
    return Response.json({ json: page_ });
  });
  const i18n = createI18n();
  await i18n.changeLanguage(language);
  await i18n.loadNamespaces(["audit-log", "common"]);
  const rootRoute = createRootRoute({
    component: () => (
      <DialogProvider>
        <Outlet />
      </DialogProvider>
    ),
  });
  const list = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => (
      <button type="button" onClick={() => void NiceModal.show(AuditHistorySheet, { target })}>
        Open history
      </button>
    ),
  });
  const auditLogs = createRoute({
    getParentRoute: () => rootRoute,
    path: "system/logs/audit",
    component: () => <p>Operation log page</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([list, auditLogs]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await userEvent.click(page.getByRole("button", { name: "Open history" }));
  await expect.element(page.getByRole("dialog")).toBeVisible();
  return { router, requests, i18n, unmount: screen.unmount };
}

const drawer = page.getByRole("dialog");
function entry(title: RegExp) {
  return drawer.getByRole("button", { name: title });
}
// The entry's list item: its node icon is the first graphic, ahead of the title's chevron.
function nodeIcon(button: Locator) {
  return button.element().closest("li")?.querySelector("svg");
}
// An element's text box, without its padding; the texts measured here fit on one line.
function textRect(element: Element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect();
}
function summaries() {
  return Array.from(
    drawer.element().querySelectorAll("li"),
    (item) => item.querySelector("p")?.textContent ?? null,
  );
}

it("lists a user's records newest first under day headings, without sign-ins", async () => {
  const { requests } = await renderDrawer({ target: USER, items: USER_ITEMS });

  await expect.element(drawer.getByText("Operation log · Zhang San")).toBeVisible();
  await expect.element(drawer.getByText("zhang@example.test")).toBeVisible();
  await expect.element(entry(/^Add members/)).toBeVisible();
  expect(requests).toStrictEqual([
    {
      pagination: "cursor",
      pageSize: 50,
      sort: "-occurredAt",
      targetId: ZHANG,
      filter: {
        combinator: "and",
        rules: [{ field: "action", operator: "!=", value: "user.signIn" }],
      },
    },
  ]);
  expect(
    drawer
      .getByRole("heading", { level: 3 })
      .elements()
      .map((heading) => heading.textContent),
  ).toStrictEqual(["Today", "Yesterday", "November 25", "November 20, 2025"]);
  expect(
    drawer
      .getByRole("button", { expanded: false })
      .elements()
      .map((button) => button.textContent),
  ).toStrictEqual([
    "Add members10:42",
    "Assign roles10:17",
    "Assign rolesFailed10:15",
    "Remove member16:08",
    "Enable two-factor authentication12:05",
    "Rename user14:05",
    "Delete user09:00",
  ]);
});

it("speaks every summary from the user, whichever side stored the record", async () => {
  const { i18n } = await renderDrawer({ target: USER, items: USER_ITEMS });

  await expect.element(entry(/^Add members/)).toBeVisible();
  expect(summaries()).toStrictEqual([
    "Added to role “Editor”",
    "Added to roles “Auditor, Editor”, Removed from role “Viewer”",
    `Not saved: ${i18n.t(getErrorCodeMessageKey(TENON_ERRORS.EMAIL_TAKEN.code))}`,
    "Removed from role “Auditor”",
    null,
    "Changed: Name",
    "Changed: Deleted",
  ]);
});

it("speaks every summary from the role in Chinese", async () => {
  await renderDrawer({ target: ROLE, items: ROLE_ITEMS, language: "zh-CN" });

  await expect.element(drawer.getByText("操作日志 · 编辑")).toBeVisible();
  await expect.element(drawer.getByText("editor", { exact: true })).toBeVisible();
  await expect.element(drawer.getByRole("listitem").first()).toBeVisible();
  expect(summaries()).toStrictEqual([
    "新增成员 Zhou Ba",
    "移除成员 Wu Jiu",
    "新增成员 Zhang San、Zhao Liu",
    "改动：权限",
  ]);
});

it("names each actor under its entry's time and keeps the action's first line on the node", async () => {
  await renderDrawer({ target: USER, items: USER_ITEMS });
  const cases = [
    [/^Add members/, "Li Si"],
    [/^Assign roles 10:17/, "Wang Wu"],
    [/^Enable two-factor/, "Zhang San"],
  ] as const;

  for (const [title, name] of cases) {
    const button = entry(title);
    await expect.element(button).toBeVisible();
    const item = drawer
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: title }) });
    const actor = textRect(item.getByText(name, { exact: true }).element());
    const time = button.element().querySelector("time")?.getBoundingClientRect();
    expect(actor.right).toBeCloseTo(time?.right ?? Number.NaN, 0);
    expect(actor.top).toBeGreaterThan(time?.bottom ?? Number.NaN);
    const line = textRect(button.element().querySelector("span") ?? document.body);
    const node = nodeIcon(button)?.getBoundingClientRect();
    expect(line.top + line.height / 2).toBeCloseTo(
      (node?.top ?? Number.NaN) + (node?.height ?? Number.NaN) / 2,
      0,
    );
  }
});

it("marks each node at its lower right and keeps the text label only on failures", async () => {
  await renderDrawer({ target: USER, items: USER_ITEMS });
  const failed = entry(/^Assign roles.*Failed/);
  const succeeded = entry(/^Assign roles 10:17/);
  const deleted = entry(/^Delete user/);

  await expect.element(failed.getByText("Failed", { exact: true })).toBeVisible();
  await expect.element(deleted).toBeVisible();
  expect(page.getByRole("dialog").element().querySelectorAll('[data-slot="badge"]')).toHaveLength(
    1,
  );
  const failedIcon = nodeIcon(failed);
  const succeededIcon = nodeIcon(succeeded);
  expect(failedIcon?.outerHTML).toBe(succeededIcon?.outerHTML);
  expect(failedIcon?.innerHTML).not.toBe(nodeIcon(deleted)?.innerHTML);
  expect(failedIcon && getComputedStyle(failedIcon).color).toBe(
    succeededIcon && getComputedStyle(succeededIcon).color,
  );

  const markSelector = '[data-slot="history-outcome-mark"]';
  expect(drawer.element().querySelectorAll(markSelector)).toHaveLength(USER_ITEMS.length);
  const failedMark = failedIcon?.parentElement?.querySelector(markSelector);
  const succeededMark = succeededIcon?.parentElement?.querySelector(markSelector);
  expect(failedMark?.innerHTML).not.toBe(succeededMark?.innerHTML);
  const actionBox = failedIcon?.getBoundingClientRect();
  const markBox = failedMark?.getBoundingClientRect();
  expect.assert(actionBox && markBox, "Expected an action icon with a result mark");
  expect(markBox.width).toBeLessThan(actionBox.width);
  expect(markBox.right).toBeGreaterThan(actionBox.right);
  expect(markBox.bottom).toBeGreaterThan(actionBox.bottom);
});

it("expands an entry in place to its changes and collapses it again", async () => {
  await renderDrawer({ target: USER, items: USER_ITEMS });
  const rename = entry(/^Rename user/);

  await userEvent.click(rename);
  await expect.element(rename).toHaveAttribute("aria-expanded", "true");
  const item = drawer
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /^Rename user/ }) });
  await expect.element(item.getByText("Zhang", { exact: true })).toBeVisible();
  await expect.element(item.getByText("Zhang San", { exact: true })).toBeVisible();

  await userEvent.click(rename);
  await expect.element(rename).toHaveAttribute("aria-expanded", "false");
  await expect.element(item.getByText("Zhang", { exact: true })).not.toBeInTheDocument();
});

it("links to the role's full operation log and says when the drawer shows only the latest", async () => {
  const capped = await renderDrawer({ target: ROLE, items: ROLE_ITEMS, hasNextPage: true });
  await expect.element(drawer.getByText("Showing the latest 50 only")).toBeVisible();
  const link = drawer.getByRole("link", {
    name: "See the full operation log, with sign-ins",
  });
  await expect.element(link).toHaveAttribute("href", `/system/logs/audit?targetId=${EDITOR}`);

  await userEvent.click(link);
  await expect.element(page.getByText("Operation log page")).toBeVisible();
  expect({ ...capped.router.state.location.search }).toStrictEqual({ targetId: EDITOR });
  await expect.element(drawer).not.toBeInTheDocument();
  await capped.unmount();
  queryClient.clear();

  await renderDrawer({ target: ROLE, items: ROLE_ITEMS });
  await expect.element(drawer.getByRole("listitem").first()).toBeVisible();
  await expect.element(drawer.getByRole("link")).toBeVisible();
  expect(drawer.getByText("Showing the latest 50 only").query()).toBeNull();
});

it("keeps full member names in the expanded details of a bulk change", async () => {
  const users = [ZHANG, ZHAO, ZHOU, WU].map((id, index) => ({
    id,
    name: `Member ${index + 1}`,
    email: `member${index + 1}@example.test`,
    isDeleted: false,
  }));
  const ids = users.map(({ id }) => id);
  const roleLog = { ...BASE, targetType: "role", targetId: EDITOR, target: EDITOR_TARGET } as const;
  await renderDrawer({
    target: ROLE,
    items: [
      {
        ...roleLog,
        action: "role.addMembers",
        details: { addedUserIds: ids },
        references: { users, roles: [] },
      },
      {
        ...roleLog,
        id: "019a17e4-3c4b-7000-8000-000000000d05",
        action: "role.delete",
        details: { removedUserIds: ids },
        references: { users, roles: [] },
      },
    ],
  });

  await expect.element(drawer.getByText("Added 4 members", { exact: true })).toBeVisible();
  await expect.element(drawer.getByText("Removed 4 members", { exact: true })).toBeVisible();
  const lastMember = drawer.getByText("Member 4", { exact: true });
  await expect.element(lastMember).not.toBeInTheDocument();
  await userEvent.click(entry(/^Add members/));
  await expect.element(lastMember).toBeVisible();
});

it("resumes a previously unread history when connectivity returns", async () => {
  onlineManager.setOnline(false);
  const { requests } = await renderDrawer({ target: USER, items: USER_ITEMS });
  const waiting = drawer.getByText(
    "You're offline. Loading will continue when you're back online.",
  );

  await expect.element(waiting).toBeVisible();
  await expect.element(drawer.getByRole("status")).not.toBeInTheDocument();
  expect(requests).toHaveLength(0);

  onlineManager.setOnline(true);
  await expect.element(entry(/^Add members/)).toBeVisible();
  await expect.element(waiting).not.toBeInTheDocument();
  expect(requests).toHaveLength(1);
});

it("rechecks fresh cached history on reopen without hiding its entries while offline", async () => {
  const { requests } = await renderDrawer({ target: USER, items: USER_ITEMS });
  const firstEntry = entry(/^Add members/);
  await expect.element(firstEntry).toBeVisible();
  expect(requests).toHaveLength(1);
  await userEvent.click(drawer.getByRole("button", { name: "Close operation log" }));
  await expect.element(drawer).not.toBeInTheDocument();

  // The fixture freezes Date, so the first response is still fresh when the drawer remounts.
  onlineManager.setOnline(false);
  await userEvent.click(page.getByRole("button", { name: "Open history" }));
  const waiting = drawer.getByText(
    "You're offline. Loading will continue when you're back online.",
  );
  await expect.element(waiting).toBeVisible();
  await expect.element(firstEntry).toBeVisible();
  expect(requests).toHaveLength(1);

  onlineManager.setOnline(true);
  await expect.poll(() => requests.length).toBe(2);
  await expect.element(waiting).not.toBeInTheDocument();
});

it("shows an empty history", async () => {
  await renderDrawer({ target: USER, items: [] });

  await expect.element(drawer.getByText("No operation records yet")).toBeVisible();
  expect(drawer.getByRole("heading", { level: 3 }).query()).toBeNull();
  await expect.element(drawer.getByRole("link")).toBeVisible();
});

it("states a failed read and loads the history on Try again", async () => {
  const { requests } = await renderDrawer({ target: USER, items: USER_ITEMS, failFirst: true });

  const retry = drawer.getByRole("button", { name: "Try again" });
  await userEvent.click(retry);
  await expect.element(entry(/^Add members/)).toBeVisible();
  await expect.element(retry).not.toBeInTheDocument();
  expect(requests).toHaveLength(2);
});
