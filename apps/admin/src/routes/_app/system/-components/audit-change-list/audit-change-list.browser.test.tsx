import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { cleanup, render } from "vitest-browser-react";

import { TenonConfigProvider } from "#/components/tenon/tenon-config-provider/tenon-config-provider.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { AuditLog } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { AuditChangeList } from "./audit-change-list.tsx";

const rootAttributes = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
afterEach(() => {
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const attribute of rootAttributes) {
    document.documentElement.setAttribute(attribute.name, attribute.value);
  }
});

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
// Catalog setup stays separate from rendering so every test uses the browser renderer directly.
async function createCatalog(language = "en") {
  const i18n = createI18n();
  await i18n.loadNamespaces("audit-log");
  await i18n.loadLanguages(language);
  await i18n.changeLanguage(language);
  return i18n;
}

// Each entry as its label, its visible text and whether the label is a raw recorded name.
function readEntries(container: HTMLElement) {
  return page
    .elementLocator(container)
    .getByRole("term")
    .elements()
    .map((term) => ({
      label: term.textContent,
      value: term.nextElementSibling?.textContent,
      isRaw: getComputedStyle(term.firstElementChild ?? term).fontFamily.includes("mono"),
    }));
}

// Each list tag as its full text, its visual mark and whether its item is struck through.
function readTags(entry: Element | null) {
  return (entry ? page.elementLocator(entry).getByRole("listitem").elements() : []).map((tag) => ({
    text: tag.textContent,
    mark: tag.querySelector('[aria-hidden="true"]')?.textContent ?? null,
    isStruck: [...tag.getElementsByTagName("span")].some((span) =>
      getComputedStyle(span).textDecorationLine.includes("line-through"),
    ),
  }));
}

it("lists a creation's initial values under localized labels and keeps unknown fields raw", async () => {
  const { container } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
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
        }}
      />
    </I18nextProvider>,
  );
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
  expect(page.getByText("legacy.audit", { exact: true }).element().tagName).toBe("CODE");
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
    const { container } = await render(
      <I18nextProvider i18n={await createCatalog("en")}>
        <AuditChangeList log={log} />
      </I18nextProvider>,
    );
    expect(readEntries(container)).toStrictEqual(expected);
    await cleanup();
  }
});

it("lists an unknown structured change by its changed paths with the full values one disclosure away", async () => {
  const from = { density: "compact", tokens: ["brand"] };
  const to = { density: "comfortable", tokens: ["brand", "panel"], motion: {} };
  const { container } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          details: {
            changes: { appearance: { from, to }, legacyFlag: { from: true, to: null } },
          },
        }}
      />
    </I18nextProvider>,
  );
  const [appearance] = container.querySelectorAll("dl > div");
  const rows = appearance
    ? [...page.elementLocator(appearance).getByRole("list").first().element().children].map(
        (row) => row.textContent,
      )
    : [];
  expect(rows).toStrictEqual([
    'density"compact"changed to"comfortable"',
    'tokens+Added "panel"',
    "motionAdded{}",
  ]);
  // The old value is Quiet Grey and its syntax colours inherit it.
  const oldValue = page.getByText('"compact"', { exact: true }).element();
  const muted = document.createElement("span");
  muted.style.color = "var(--muted-foreground)";
  container.append(muted);
  expect(getComputedStyle(oldValue).color).toBe(getComputedStyle(muted).color);
  [...oldValue.getElementsByTagName("*")].forEach((child) =>
    expect(getComputedStyle(child).color).toBe(getComputedStyle(muted).color),
  );
  muted.remove();
  expect(page.elementLocator(container).getByRole("definition").elements()[1]?.textContent).toBe(
    "truechanged to—Empty",
  );

  const trigger = page.getByRole("button", { name: /Full value/i }).element();
  expect(trigger?.getAttribute("aria-expanded")).toBe("false");
  expect(page.getByRole("group", { name: "appearance", exact: true }).query()).toBeNull();
  await userEvent.click(page.getByRole("button", { name: /Full value/i }));
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  const viewers = page.getByRole("group", { name: "appearance", exact: true }).elements();
  expect(viewers).toHaveLength(1);
  expect(viewers?.[0]?.getAttribute("aria-label")).toBe("appearance");
  expect(viewers?.[0]?.textContent).toContain('"from": {');
  expect(viewers?.[0]?.textContent).toContain('"motion": {}');
});

it("shows a long structure as its size and a created structure in the viewer", async () => {
  const long = { a: "x".repeat(30), b: "y".repeat(30) };
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          details: {
            changes: {
              profile: { from: { nested: long }, to: { nested: { ...long, c: 1 } } },
              created: { from: null, to: { theme: "dark" } },
            },
          },
        }}
      />
    </I18nextProvider>,
  );
  expect(page.getByRole("listitem").first().element()?.textContent).toBe("nested.cAdded1");
  expect(
    page.getByRole("group", { name: "created", exact: true }).query()?.getAttribute("aria-label"),
  ).toBe("created");
  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          details: { changes: { profile: { from: { nested: long }, to: { nested: [1, 2] } } } },
        }}
      />
    </I18nextProvider>,
  );
  expect(page.getByText("{…} 2 keys", { exact: true }).element()?.textContent).toBe("{…} 2 keys");
});

it("lists permission and role changes as neutral kept, added and removed tags", async () => {
  const { container: permissions } = await render(
    <TenonConfigProvider config={{}}>
      <I18nextProvider i18n={await createCatalog("en")}>
        <AuditChangeList
          log={{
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
          }}
        />
      </I18nextProvider>
    </TenonConfigProvider>,
  );
  // Kept and added items follow the new value's order; removed items follow them.
  expect(readTags(permissions.querySelector("dl > div"))).toStrictEqual([
    { text: "+Added Read roles", mark: "+", isStruck: false },
    { text: "Read users", mark: null, isStruck: false },
    { text: "+Added unknown.key", mark: "+", isStruck: false },
    { text: "−Removed Create users", mark: "−", isStruck: true },
  ]);
  // Status colours stay out of the change list; the marks and their text carry the meaning.
  const badges = [...permissions.querySelectorAll('[data-slot="badge"]')];
  expect(badges).toHaveLength(4);
  const neutral = document.createElement("span");
  neutral.style.color = "var(--secondary-foreground)";
  neutral.style.backgroundColor = "var(--secondary)";
  permissions.append(neutral);
  badges.slice(0, 3).forEach((badge) => {
    expect(getComputedStyle(badge).color).toBe(getComputedStyle(neutral).color);
    expect(getComputedStyle(badge).backgroundColor).toBe(getComputedStyle(neutral).backgroundColor);
  });
  neutral.style.color = "var(--muted-foreground)";
  expect(badges[3] && getComputedStyle(badges[3]).color).toBe(getComputedStyle(neutral).color);
  neutral.remove();
  // A truncated raw key keeps its full text on hover; catalog labels need none.
  expect(
    [...page.elementLocator(permissions).getByTitle(/./).elements()].map((label) =>
      label.getAttribute("title"),
    ),
  ).toStrictEqual(["unknown.key"]);
  await cleanup();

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
  const { container: roles } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList log={roleLog} />
    </I18nextProvider>,
  );
  const entry = roles.querySelector("dl > div");
  expect(page.getByRole("term").first().query()?.textContent).toBe("Roles");
  expect(readTags(entry)).toStrictEqual([
    { text: "+Added Viewers (viewers)Deleted", mark: "+", isStruck: false },
    { text: "+Added gone", mark: "+", isStruck: false },
    { text: "−Removed Editors (editors)", mark: "−", isStruck: true },
  ]);
  expect(
    [...page.elementLocator(roles).getByTitle(/./).elements()].map((label) =>
      label.getAttribute("title"),
    ),
  ).toStrictEqual(["Viewers (viewers)", "gone", "Editors (editors)"]);
  await cleanup();

  const { container: chinese } = await render(
    <I18nextProvider i18n={await createCatalog("zh-CN")}>
      <AuditChangeList log={roleLog} />
    </I18nextProvider>,
  );
  expect(readTags(chinese.querySelector("dl > div")).map(({ text }) => text)).toStrictEqual([
    "+新增 查看者 (viewers)已删除",
    "+新增 gone",
    "−移除 编辑 (editors)",
  ]);
});

it("resolves member extras to current users, keeps an unresolved ID and omits empty extras", async () => {
  const { container } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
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
        }}
      />
    </I18nextProvider>,
  );
  expect(readEntries(container)).toStrictEqual([
    { label: "Deleted", value: "Nochanged toYes", isRaw: false },
    { label: "Members removed", value: `Adaada@example.testDeleted${GRACE}`, isRaw: false },
  ]);
  expect(page.getByText(GRACE, { exact: true }).element().tagName).toBe("CODE");
  await cleanup();

  const { container: empty } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          action: "role.delete",
          targetType: "role",
          target: { ...ROLE_TARGET, deleted: true },
          details: { changes: { deleted: { from: false, to: true } }, removedUserIds: [] },
        }}
      />
    </I18nextProvider>,
  );
  expect(readEntries(empty)).toStrictEqual([
    { label: "Deleted", value: "Nochanged toYes", isRaw: false },
  ]);
});

it("says no field changed for an empty successful record and names a requested setup email", async () => {
  const cases: AuditLog["details"][] = [{}, { changes: {} }];
  expect(cases).toHaveLength(2);
  for (const details of cases) {
    const { container: empty } = await render(
      <I18nextProvider i18n={await createCatalog("en")}>
        <AuditChangeList log={{ ...BASE, action: "user.resetPassword", details }} />
      </I18nextProvider>,
    );
    expect(page.getByRole("term").query()).toBeNull();
    expect(empty.textContent).toBe("No field changed");
    await cleanup();
  }

  const { container: setup } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          action: "user.sendSetupEmail",
          details: { changes: {}, setupEmailRequested: true },
        }}
      />
    </I18nextProvider>,
  );
  expect(readEntries(setup)).toStrictEqual([
    { label: "Setup email requested", value: "Yes", isRaw: false },
  ]);
});

it("names welcome and password-reset email requests in both languages", async () => {
  const cases = [
    {
      action: "user.sendWelcomeEmail",
      details: { changes: {}, welcomeEmailRequested: true },
      labels: { en: "Welcome email requested", "zh-CN": "已请求欢迎邮件" },
    },
    {
      action: "user.resetPassword",
      details: { changes: {}, passwordResetEmailRequested: true },
      labels: { en: "Password reset email requested", "zh-CN": "已请求密码重置邮件" },
    },
  ] satisfies {
    action: AuditLog["action"];
    details: AuditLog["details"];
    labels: Record<string, string>;
  }[];
  expect(cases).toHaveLength(2);
  for (const entry of cases) {
    for (const locale of ["en", "zh-CN"] as const) {
      const { container } = await render(
        <I18nextProvider i18n={await createCatalog(locale)}>
          <AuditChangeList log={{ ...BASE, action: entry.action, details: entry.details }} />
        </I18nextProvider>,
      );
      expect(readEntries(container)).toStrictEqual([
        { label: entry.labels[locale], value: locale === "en" ? "Yes" : "是", isRaw: false },
      ]);
      await cleanup();
    }
  }
});

it("leaves a failure's reason and attempt to the sheet and says nothing changed", async () => {
  const { container: email } = await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditChangeList
        log={{
          ...BASE,
          action: "user.create",
          targetId: null,
          target: null,
          outcome: "failure",
          errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
          details: { email: "taken@example.test" },
        }}
      />
    </I18nextProvider>,
  );
  expect(page.getByRole("term").query()).toBeNull();
  expect(email.textContent).toBe("Nothing changed because the action failed");
  await cleanup();

  const { container: key } = await render(
    <I18nextProvider i18n={await createCatalog("zh-CN")}>
      <AuditChangeList
        log={{
          ...BASE,
          action: "role.create",
          targetType: "role",
          targetId: null,
          target: null,
          outcome: "failure",
          errorCode: "RETIRED_CODE",
          details: { key: "editors" },
        }}
      />
    </I18nextProvider>,
  );
  expect(page.getByRole("term").query()).toBeNull();
  expect(key.textContent).toBe("操作失败，未做任何变更");
});
