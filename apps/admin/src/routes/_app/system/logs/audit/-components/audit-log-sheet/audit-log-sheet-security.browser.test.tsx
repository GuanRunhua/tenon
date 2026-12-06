import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { cleanup, render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { AuditLog } from "@tenon/contracts";

import { AuditLogSheet } from "./audit-log-sheet.tsx";

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const DISABLE: AuditLog = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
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
  ipAddress: null,
  userAgent: CHROME,
  details: { changes: { disabled: { from: false, to: true } } },
  references: { users: [], roles: [] },
};
// The flow is the Sheet's only ordered list, in every language.
// Catalog setup stays separate from rendering so every test uses the browser renderer directly.
async function createCatalog(language = "en") {
  await page.viewport(1280, 800);
  const i18n = createI18n();
  await i18n.loadNamespaces("audit-log");
  await i18n.loadLanguages(language);
  await i18n.changeLanguage(language);
  return i18n;
}

// Each Technical details row as its label and its value.
function readTechnicalRows(sheet: Element) {
  const trigger = findTechnicalTrigger(sheet);
  const panel = trigger && document.getElementById(trigger.getAttribute("aria-controls") ?? "");
  return [...(panel?.querySelectorAll("dl > div") ?? [])].map((row) => ({
    label: page.elementLocator(row).getByRole("term").element().textContent,
    value: page.elementLocator(row).getByRole("definition").element().textContent,
  }));
}

// Both languages name the same disclosure; its expanded state points at the technical rows.
function findTechnicalTrigger(sheet: Element) {
  return page
    .elementLocator(sheet)
    .getByRole("button", { name: /^(Technical details|技术详情)/ })
    .element();
}

it("shows anonymous security failure without empty Changes or Actor ID, and keeps initiating metadata", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{
          ...DISABLE,
          action: "user.signIn",
          actorId: null,
          actorName: null,
          actorEmail: null,
          isActorDeleted: false,
          outcome: "failure",
          errorCode: "INVALID_EMAIL_OR_PASSWORD",
          details: {},
        }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("list").first().element()?.textContent).toContain("Not signed in");
  expect(page.getByRole("dialog").element().textContent).not.toContain("No field changed");
  await expect
    .element(page.getByRole("heading", { name: "Changes", exact: true }))
    .not.toBeInTheDocument();
  await userEvent.click(findTechnicalTrigger(page.getByRole("dialog").element()));
  expect(
    readTechnicalRows(page.getByRole("dialog").element()).some((row) => row.label === "Actor ID"),
  ).toBe(false);
  expect(
    readTechnicalRows(page.getByRole("dialog").element()).some(
      (row) => row.label === "Initiating device",
    ),
  ).toBe(true);
});
it("retains count zero and separately labels the affected device, while legacy missing extras stay omitted", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{
          ...DISABLE,
          action: "user.revokeSession",
          details: {
            changes: {},
            revokedSessionCount: 0,
            affectedUserAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140",
          },
        }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("region", { name: "Event information" }).query()?.textContent).toContain(
    "Sessions signed out0Signed-out deviceFirefox · Windows",
  );
  await expect
    .element(page.getByRole("heading", { name: "Changes", exact: true }))
    .not.toBeInTheDocument();
  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{
          ...DISABLE,
          action: "user.revokeSessions",
          details: { changes: {} },
        }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("region", { name: "Event information" }).query()).toBeNull();
});

it("reads credential-reset 2FA impact as true, false or historically absent in both languages", async () => {
  const cases = [
    { language: "en", cleared: true, label: "Two-factor authentication cleared", value: "Yes" },
    { language: "en", cleared: false, label: "Two-factor authentication cleared", value: "No" },
    { language: "zh-CN", cleared: true, label: "已清除两步验证", value: "是" },
    { language: "zh-CN", cleared: false, label: "已清除两步验证", value: "否" },
  ];
  expect(cases).toHaveLength(4);
  for (const { language, cleared, label, value } of cases) {
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog(language)}>
        <AuditLogSheet
          log={{
            ...DISABLE,
            action: "user.resetPassword",
            details: { isTwoFactorCleared: cleared },
          }}
          open
          onOpenChange={() => {}}
          finalFocus={() => null}
        />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const term = page.getByText(label, { exact: true }).element();
    expect(term.nextElementSibling?.textContent).toBe(value);
  }
  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{ ...DISABLE, action: "user.resetPassword", details: {} }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByRole("region", { name: "Event information" }).query()).toBeNull();
});

it("names every new 2FA security action in both languages without empty field-change copy", async () => {
  const actions = [
    {
      action: "user.enableTwoFactor",
      english: "Enable two-factor authentication",
      chinese: "启用两步验证",
    },
    {
      action: "user.disableTwoFactor",
      english: "Disable two-factor authentication",
      chinese: "关闭两步验证",
    },
    {
      action: "user.regenerateBackupCodes",
      english: "Regenerate backup codes",
      chinese: "重新生成备用码",
    },
    {
      action: "user.addAuthenticator",
      english: "Add authenticator",
      chinese: "添加验证器",
    },
  ] as const;
  expect(actions).toHaveLength(4);
  for (const { action, english, chinese } of actions) {
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog("en")}>
        <AuditLogSheet
          log={{ ...DISABLE, action, details: {} }}
          open
          onOpenChange={() => {}}
          finalFocus={() => null}
        />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const englishSheet = page.getByRole("dialog").element();
    expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe(english);
    expect(englishSheet.textContent).not.toContain("No field changed");
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog("zh-CN")}>
        <AuditLogSheet
          log={{ ...DISABLE, action, details: {} }}
          open
          onOpenChange={() => {}}
          finalFocus={() => null}
        />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const chineseSheet = page.getByRole("dialog").element();
    expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe(chinese);
    expect(chineseSheet.textContent).not.toContain("没有字段变更");
  }
});

it("names the passkey of add and remove records, and the reset's removed count including zero", async () => {
  const cases = [
    {
      log: { ...DISABLE, action: "user.addPasskey", details: { passkeyName: "Safari · iOS" } },
      language: "en",
      title: "Add passkey",
      entry: ["Passkey", "Safari · iOS"],
    },
    {
      log: { ...DISABLE, action: "user.removePasskey", details: { passkeyName: "Safari · iOS" } },
      language: "zh-CN",
      title: "删除通行密钥",
      entry: ["通行密钥", "Safari · iOS"],
    },
    {
      log: { ...DISABLE, action: "user.resetPassword", details: { removedPasskeyCount: 0 } },
      language: "en",
      title: "Reset sign-in methods",
      entry: ["Passkeys removed", "0"],
    },
    {
      log: { ...DISABLE, action: "user.resetPassword", details: { removedPasskeyCount: 2 } },
      language: "zh-CN",
      title: "重设登录方式",
      entry: ["删除的通行密钥数", "2"],
    },
  ] satisfies { log: AuditLog; language: string; title: string; entry: string[] }[];
  expect(cases).toHaveLength(4);
  for (const { log, language, title, entry } of cases) {
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog(language)}>
        <AuditLogSheet log={log} open onOpenChange={() => {}} finalFocus={() => null} />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe(title);
    const rows = [...page.getByRole("dialog").element().querySelectorAll("section dl > div")].map(
      (row) => [
        page.elementLocator(row).getByRole("term").element().textContent,
        page.elementLocator(row).getByRole("definition").element().textContent,
      ],
    );
    expect(rows).toContainEqual(entry);
  }
});
