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
    isRaw: entry.querySelector("dt .font-mono") !== null,
  }));
}

// Each list tag as its full text, its visual mark and whether its item is struck through.
function readTags(entry: Element | null) {
  return [...(entry?.querySelectorAll("dd li") ?? [])].map((tag) => ({
    text: tag.textContent,
    mark: tag.querySelector('[aria-hidden="true"]')?.textContent ?? null,
    isStruck: tag.querySelector(".line-through") !== null,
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
  // A creation lists its items plain: nothing reads as added.
  expect(readTags(container.querySelector("dl > div:nth-child(3)"))).toStrictEqual([
    { text: "Read users", mark: null, isStruck: false },
    { text: "legacy.audit", mark: null, isStruck: false },
  ]);
  expect(container.querySelector("dl > div:nth-child(3) li:last-child code")?.textContent).toBe(
    "legacy.audit",
  );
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
    // The old value stays readable: muted, never struck through.
    expect(container.querySelector(".line-through")).toBeNull();
    await act(async () => root?.unmount());
    document.body.replaceChildren();
  }
});

it("lists an unknown structured change by its changed paths with the full values one disclosure away", async () => {
  const from = { density: "compact", tokens: ["brand"] };
  const to = { density: "comfortable", tokens: ["brand", "panel"], motion: {} };
  const container = await mount({
    ...BASE,
    details: {
      changes: { appearance: { from, to }, legacyFlag: { from: true, to: null } },
    },
  });
  const [appearance, legacyFlag] = container.querySelectorAll("dl > div");
  const rows = [...(appearance?.querySelectorAll("dd > div > ul > li") ?? [])].map(
    (row) => row.textContent,
  );
  expect(rows).toStrictEqual([
    'density"compact"changed to"comfortable"',
    'tokens+Added "panel"',
    "motionAdded{}",
  ]);
  // The old value is Quiet Grey and its syntax colours inherit it.
  expect(
    appearance?.querySelector(".text-muted-foreground.\\*\\*\\:text-inherit")?.textContent,
  ).toBe('"compact"');
  expect(legacyFlag?.querySelector("dd")?.textContent).toBe("truechanged to—Empty");

  const trigger = appearance?.querySelector<HTMLButtonElement>("button[aria-expanded]");
  expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  expect(appearance?.querySelector('[role="group"]')).toBeNull();
  await act(async () => trigger?.click());
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  const viewers = appearance?.querySelectorAll('[role="group"]');
  expect(viewers).toHaveLength(1);
  expect(viewers?.[0]?.getAttribute("aria-label")).toBe("appearance");
  expect(viewers?.[0]?.textContent).toContain('"from": {');
  expect(viewers?.[0]?.textContent).toContain('"motion": {}');
});

it("shows a long structure as its size and a created structure in the viewer", async () => {
  const long = { a: "x".repeat(30), b: "y".repeat(30) };
  const container = await mount({
    ...BASE,
    details: {
      changes: {
        profile: { from: { nested: long }, to: { nested: { ...long, c: 1 } } },
        created: { from: null, to: { theme: "dark" } },
      },
    },
  });
  const [profile, created] = container.querySelectorAll("dl > div");
  expect(profile?.querySelector("li")?.textContent).toBe("nested.cAdded1");
  expect(created?.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("created");
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const changed = await mount({
    ...BASE,
    details: { changes: { profile: { from: { nested: long }, to: { nested: [1, 2] } } } },
  });
  expect(changed.querySelector("li code")?.textContent).toBe("{…} 2 keys");
});

it("lists permission and role changes as neutral kept, added and removed tags", async () => {
  const permissions = await mount({
    ...BASE,
    action: "role.update",
    targetType: "role",
    target: ROLE_TARGET,
    details: {
      changes: {
        permissions: {
          from: ["user.read", "user.create"],
          to: ["role.read", "user.read", "unknown.key"],
        },
      },
    },
  });
  // Kept and added items follow the new value's order; removed items follow them.
  expect(readTags(permissions.querySelector("dl > div"))).toStrictEqual([
    { text: "+Added Read roles", mark: "+", isStruck: false },
    { text: "Read users", mark: null, isStruck: false },
    { text: "+Added unknown.key", mark: "+", isStruck: false },
    { text: "−Removed Create users", mark: "−", isStruck: true },
  ]);
  // Status colours stay out of the change list; the marks and their text carry the meaning.
  const toneClasses = [...permissions.querySelectorAll("*")]
    .flatMap((element) => [...element.classList])
    .filter((name) => /^(?:bg|text|border)-(?:destructive|success)/.test(name));
  expect(toneClasses).toStrictEqual([]);
  // A truncated raw key keeps its full text on hover; catalog labels need none.
  expect(
    [...permissions.querySelectorAll("dd li [title]")].map((label) => label.getAttribute("title")),
  ).toStrictEqual(["unknown.key"]);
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
  const entry = roles.querySelector("dl > div");
  expect(entry?.querySelector("dt")?.textContent).toBe("Roles");
  expect(readTags(entry)).toStrictEqual([
    { text: "+Added Viewers (viewers)Deleted", mark: "+", isStruck: false },
    { text: "+Added gone", mark: "+", isStruck: false },
    { text: "−Removed Editors (editors)", mark: "−", isStruck: true },
  ]);
  expect(
    [...(entry?.querySelectorAll("li [title]") ?? [])].map((label) => label.getAttribute("title")),
  ).toStrictEqual(["Viewers (viewers)", "gone", "Editors (editors)"]);
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const chinese = await mount(roleLog, "zh-CN");
  expect(readTags(chinese.querySelector("dl > div")).map(({ text }) => text)).toStrictEqual([
    "+新增 查看者 (viewers)已删除",
    "+新增 gone",
    "−移除 编辑 (editors)",
  ]);
});

it("resolves member extras to current users, keeps an unresolved ID and omits empty extras", async () => {
  const container = await mount({
    ...BASE,
    action: "role.delete",
    targetType: "role",
    target: { ...ROLE_TARGET, deleted: true },
    details: {
      changes: { deleted: { from: false, to: true } },
      addedUserIds: [],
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
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const empty = await mount({
    ...BASE,
    action: "role.delete",
    targetType: "role",
    target: { ...ROLE_TARGET, deleted: true },
    details: { changes: { deleted: { from: false, to: true } }, removedUserIds: [] },
  });
  expect(readEntries(empty)).toStrictEqual([
    { label: "Deleted", value: "Nochanged toYes", isRaw: false },
  ]);
});

it("says no field changed for an empty successful record and names a requested setup email", async () => {
  const cases: AuditLog["details"][] = [{}, { changes: {} }];
  expect(cases).toHaveLength(2);
  for (const details of cases) {
    const empty = await mount({ ...BASE, action: "user.resetPassword", details });
    expect(empty.querySelector("dl")).toBeNull();
    expect(empty.textContent).toBe("No field changed");
    await act(async () => root?.unmount());
    document.body.replaceChildren();
  }

  const setup = await mount({
    ...BASE,
    action: "user.sendSetupEmail",
    details: { changes: {}, setupEmailRequested: true },
  });
  expect(readEntries(setup)).toStrictEqual([
    { label: "Setup email requested", value: "Yes", isRaw: false },
  ]);
});

it("leaves a failure's reason and attempt to the sheet and says nothing changed", async () => {
  const email = await mount({
    ...BASE,
    action: "user.create",
    targetId: null,
    target: null,
    outcome: "failure",
    errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
    details: { email: "taken@example.test" },
  });
  expect(email.querySelector("dl")).toBeNull();
  expect(email.textContent).toBe("Nothing changed because the action failed");
  await act(async () => root?.unmount());
  document.body.replaceChildren();

  const key = await mount(
    {
      ...BASE,
      action: "role.create",
      targetType: "role",
      targetId: null,
      target: null,
      outcome: "failure",
      errorCode: "RETIRED_CODE",
      details: { key: "editors" },
    },
    "zh-CN",
  );
  expect(key.querySelector("dl")).toBeNull();
  expect(key.textContent).toBe("操作失败，未做任何变更");
});
