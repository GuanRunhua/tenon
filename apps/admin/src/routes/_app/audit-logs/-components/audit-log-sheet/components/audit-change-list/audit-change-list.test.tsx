// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { AuditLog } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { AuditChangeList } from "./audit-change-list.tsx";

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const TARGET = "019a17e4-3c4b-7000-8000-000000000010";
const BASE: AuditLog = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
  occurredAt: "2026-10-11T08:30:15.000Z",
  action: "user.update",
  targetType: "user",
  targetId: TARGET,
  target: { type: "user", name: "Ada", email: "ada@example.test", deleted: false },
  outcome: "success",
  errorCode: null,
  actorId: GRACE,
  actorName: "Grace",
  actorEmail: "grace@example.test",
  actorDeleted: false,
  requestId: "request-1",
  ipAddress: null,
  userAgent: null,
  details: { changes: {} },
  references: { users: [], roles: [] },
};
const ROLE_TARGET = {
  type: "role",
  key: "editors",
  name: { en: "Editors", "zh-CN": "编辑" },
  deleted: false,
} as const;
let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// The real catalogs and locale resolver render one record's details.
async function mount(log: AuditLog, language = "en") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("audit-log");
  if (language !== "en") {
    await i18n.loadLanguages(language);
    await i18n.changeLanguage(language);
  }
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <AuditChangeList log={log} />
      </I18nextProvider>,
    ),
  );
  return container;
}

// Each entry as its label, its visible text and whether the label is a raw recorded name.
function readEntries(container: HTMLElement) {
  return [...container.querySelectorAll("dl > div")].map((entry) => ({
    label: entry.querySelector("dt")?.textContent,
    value: entry.querySelector("dd")?.textContent,
    isRaw: entry.querySelector("dt")?.classList.contains("font-mono") ?? false,
  }));
}

// Added and removed groups, each as its heading and its listed items.
function readListGroups(entry: Element | undefined) {
  return [...(entry?.querySelectorAll("dd > div > div") ?? [])].map((group) => ({
    heading: group.querySelector("span")?.textContent,
    items: [...group.querySelectorAll("li")].map((item) => item.textContent),
  }));
}

it("lists a creation's initial values under localized labels and keeps unknown fields raw", async () => {
  const container = await mount({
    ...BASE,
    action: "role.create",
    targetType: "role",
    target: ROLE_TARGET,
    details: {
      changes: {
        nameEn: { from: null, to: "Legacy editors" },
        permissions: { from: null, to: ["user.read", "legacy.audit"] },
        "name.en": { from: null, to: "Editors" },
        key: { from: null, to: "editors" },
      },
    },
  });
  expect(readEntries(container)).toStrictEqual([
    { label: "Key", value: "editors", isRaw: false },
    { label: "English name", value: "Editors", isRaw: false },
    { label: "Permissions", value: "Read userslegacy.audit", isRaw: false },
    { label: "nameEn", value: '"Legacy editors"', isRaw: true },
  ]);
  expect(container.textContent).not.toContain("changed to");
  const permissions = [...container.querySelectorAll("dl > div:nth-child(3) li")];
  expect(permissions.map((item) => item.textContent)).toStrictEqual(["Read users", "legacy.audit"]);
  expect(permissions[1]?.querySelector("code")?.textContent).toBe("legacy.audit");
});

it("reads updates as from → to, with yes/no booleans and cleared text shown as empty", async () => {
  const cases: [AuditLog, { label: string; value: string; isRaw: boolean }[]][] = [
    [
      { ...BASE, details: { changes: { name: { from: "Ada", to: "Ada L." } } } },
      [{ label: "Name", value: "Adachanged toAda L.", isRaw: false }],
    ],
    [
      {
        ...BASE,
        action: "user.disable",
        details: { changes: { disabled: { from: false, to: true } } },
      },
      [{ label: "Disabled", value: "Nochanged toYes", isRaw: false }],
    ],
    [
      {
        ...BASE,
        action: "role.update",
        targetType: "role",
        target: ROLE_TARGET,
        details: { changes: { "name.zh-CN": { from: "编辑", to: null } } },
      },
      [{ label: "Simplified Chinese name", value: "编辑changed to—Empty", isRaw: false }],
    ],
    [
      // A known field whose recorded shape changed keeps its label and shows the JSON value.
      { ...BASE, details: { changes: { deleted: { from: "no", to: 1 } } } },
      [{ label: "Deleted", value: '"no"changed to1', isRaw: false }],
    ],
  ];
  expect(cases).toHaveLength(4);
  for (const [log, expected] of cases) {
    const container = await mount(log);
    expect(readEntries(container)).toStrictEqual(expected);
    await act(async () => root?.unmount());
    document.body.replaceChildren();
  }
});

it("compares permission and role lists as added and removed, resolving names and deleted roles", async () => {
  const permissions = await mount({
    ...BASE,
    action: "role.update",
    targetType: "role",
    target: ROLE_TARGET,
    details: {
      changes: {
        permissions: {
          from: ["user.read", "user.create"],
          to: ["user.read", "role.read", "unknown.key"],
        },
      },
    },
  });
  expect(readListGroups(permissions.querySelector("dl > div") ?? undefined)).toStrictEqual([
    { heading: "Added", items: ["Read roles", "unknown.key"] },
    { heading: "Removed", items: ["Create users"] },
  ]);
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const roleLog: AuditLog = {
    ...BASE,
    action: "user.setRoles",
    details: { changes: { roles: { from: ["editors"], to: ["viewers", "gone"] } } },
    references: {
      users: [],
      roles: [
        { key: "editors", name: { en: "Editors", "zh-CN": "编辑" }, deleted: false },
        { key: "viewers", name: { en: "Viewers", "zh-CN": "查看者" }, deleted: true },
      ],
    },
  };
  const roles = await mount(roleLog);
  const entry = roles.querySelector("dl > div") ?? undefined;
  expect(entry?.querySelector("dt")?.textContent).toBe("Roles");
  expect(readListGroups(entry)).toStrictEqual([
    { heading: "Added", items: ["Viewers (viewers)Deleted", "gone"] },
    { heading: "Removed", items: ["Editors (editors)"] },
  ]);
  expect(entry?.querySelector('[title="Viewers (viewers)"]')).not.toBeNull();
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const chinese = await mount(roleLog, "zh-CN");
  expect(readListGroups(chinese.querySelector("dl > div") ?? undefined)).toStrictEqual([
    { heading: "新增", items: ["查看者 (viewers)已删除", "gone"] },
    { heading: "移除", items: ["编辑 (editors)"] },
  ]);
});

it("resolves member extras to current users and keeps an unresolved ID", async () => {
  const container = await mount({
    ...BASE,
    action: "role.delete",
    targetType: "role",
    target: { ...ROLE_TARGET, deleted: true },
    details: {
      changes: { deleted: { from: false, to: true } },
      removedUserIds: [ADA, GRACE],
    },
    references: {
      users: [{ id: ADA, name: "Ada", email: "ada@example.test", deleted: true }],
      roles: [],
    },
  });
  expect(readEntries(container)).toStrictEqual([
    { label: "Deleted", value: "Nochanged toYes", isRaw: false },
    { label: "Members removed", value: `Adaada@example.testDeleted${GRACE}`, isRaw: false },
  ]);
  expect(container.querySelector("li:last-child code")?.textContent).toBe(GRACE);
});

it("shows no changes for an empty successful record and names a requested setup email", async () => {
  const empty = await mount({ ...BASE, action: "user.resetPassword", details: {} });
  expect(empty.querySelector("dl")).toBeNull();
  expect(empty.textContent).toBe("No changes");
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const setup = await mount({
    ...BASE,
    action: "user.sendSetupEmail",
    details: { changes: {}, setupEmailRequested: true },
  });
  expect(readEntries(setup)).toStrictEqual([
    { label: "Setup email requested", value: "Yes", isRaw: false },
  ]);
});

it("explains a failure with the registry message and the attempted email or key", async () => {
  const email = await mount({
    ...BASE,
    action: "user.create",
    targetId: null,
    target: null,
    outcome: "failure",
    errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
    details: { email: "taken@example.test" },
  });
  expect(readEntries(email)).toStrictEqual([
    { label: "Failure reason", value: "This email address is already in use.", isRaw: false },
    { label: "Attempted email", value: "taken@example.test", isRaw: false },
  ]);
  expect(email.textContent).not.toContain("No changes");
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const key = await mount({
    ...BASE,
    action: "role.create",
    targetType: "role",
    targetId: null,
    target: null,
    outcome: "failure",
    errorCode: "RETIRED_CODE",
    details: { key: "editors" },
  });
  expect(readEntries(key)).toStrictEqual([
    { label: "Failure reason", value: "Something went wrong. Please try again.", isRaw: false },
    { label: "Attempted key", value: "editors", isRaw: false },
  ]);
});
