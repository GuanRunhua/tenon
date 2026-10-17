// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { AuditLog } from "@tenon/contracts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { AuditLogSheet } from "./audit-log-sheet.tsx";

const ADA = "019a17e4-3c4b-7000-8000-00000000a0a1";
const GRACE = "019a17e4-3c4b-7000-8000-00000000b0b2";
const MISSING = "019a17e4-3c4b-7000-8000-0000deadbeef";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const DISABLE: AuditLog = {
  id: "019a17e4-3c4b-7000-8000-000000000020",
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
  ipAddress: null,
  userAgent: CHROME,
  details: { changes: { disabled: { from: false, to: true } } },
  references: { users: [], roles: [] },
};
const FAILED_CREATE: AuditLog = {
  ...DISABLE,
  action: "user.create",
  targetId: null,
  target: null,
  outcome: "failure",
  errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
  actorDeleted: false,
  ipAddress: "203.0.113.7",
  userAgent: "Mozilla/5.0 Fixture",
  details: { email: "taken@example.test" },
};
// The flow is the Sheet's only ordered list, in every language.
const FLOW = "ol";
let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// The open Sheet of one record with the real catalogs.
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
        <AuditLogSheet log={log} open onOpenChange={() => {}} finalFocus={() => null} />
      </I18nextProvider>,
    ),
  );
  const sheet = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!sheet) {
    throw new Error("Expected the record Sheet");
  }
  return sheet;
}

// Each case starts from a clean document, so one test can compare several records.
async function remount(log: AuditLog, language = "en") {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  return mount(log, language);
}

// Each flow step as its spoken field name and its visible lines.
function readFlow(sheet: HTMLElement) {
  return [...(sheet.querySelector(FLOW)?.children ?? [])].map((step) => {
    const [label, ...lines] = [...(step.querySelector(":scope > div")?.children ?? [])];
    return {
      label: label?.classList.contains("sr-only") ? label.textContent : null,
      lines: lines.map((line) => line.textContent),
    };
  });
}

// Each Technical details row as its label and its value.
function readTechnicalRows(sheet: HTMLElement) {
  const trigger = sheet.querySelector('button[aria-expanded="true"]');
  const panel = trigger && document.getElementById(trigger.getAttribute("aria-controls") ?? "");
  return [...(panel?.querySelectorAll("dl > div") ?? [])].map((row) => ({
    label: row.querySelector("dt")?.textContent,
    value: row.querySelector("dd")?.textContent,
  }));
}

// The disclosure is the only control that reports an expanded state.
function findTechnicalTrigger(sheet: HTMLElement) {
  const trigger = sheet.querySelector<HTMLButtonElement>("button[aria-expanded]");
  if (!trigger) {
    throw new Error("Expected the Technical details trigger");
  }
  return trigger;
}

it("describes the record by its outcome, time and an actor → action → target flow", async () => {
  const sheet = await mount(DISABLE);
  expect(sheet.querySelector("h2")?.textContent).toBe("Disable user");
  const description = document.getElementById(sheet.getAttribute("aria-describedby") ?? "");
  expect(description?.tagName).toBe("DIV");
  // A label on the list would replace its steps in the dialog's computed description.
  expect(description?.querySelector(FLOW)?.hasAttribute("aria-label")).toBe(false);
  expect(description?.textContent).toMatch(/^Succeeded/);
  expect(description?.textContent).toContain("ActorGrace");
  expect(description?.textContent).toContain("TargetAda");
  const time = description?.querySelector("time");
  expect(time?.getAttribute("datetime")).toBe(DISABLE.occurredAt);
  expect(time?.textContent).toMatch(/\d{2}:\d{2}:15/);

  expect(readFlow(sheet)).toStrictEqual([
    { label: "Actor", lines: ["GraceDeleted", "grace@example.test"] },
    { label: "Action", lines: ["Disable user"] },
    { label: "Target", lines: ["AdaDeleted", "User · ada@example.test"] },
  ]);
  const steps = [...(sheet.querySelector(FLOW)?.children ?? [])];
  expect(steps.map((step) => step.tagName)).toStrictEqual(["LI", "LI", "LI"]);
  // Nodes and rails are drawing only; the actor node shows the name's first character.
  expect(
    steps.map((step) => step.querySelector(":scope > span")?.getAttribute("aria-hidden")),
  ).toStrictEqual(["true", "true", "true"]);
  expect(steps[0]?.querySelector(":scope > span")?.textContent).toBe("G");
  expect(sheet.textContent).not.toContain("(failed)");
});

it("names role, unresolvable and not-created targets in the flow", async () => {
  const role: AuditLog = {
    ...DISABLE,
    action: "role.update",
    targetType: "role",
    targetId: MISSING,
    target: {
      type: "role",
      key: "editors",
      name: { en: "Editors", "zh-CN": "编辑" },
      deleted: false,
    },
    actorDeleted: false,
    details: { changes: { "name.en": { from: "Writers", to: "Editors" } } },
  };
  const cases: [AuditLog, string, (string | null)[]][] = [
    [role, "en", ["Editors", "Role · editors"]],
    [role, "zh-CN", ["编辑", "角色 · editors"]],
    [{ ...role, target: null }, "en", ["Role no longer exists", "…deadbeef"]],
    [{ ...role, target: null }, "zh-CN", ["角色已不存在", "…deadbeef"]],
    [FAILED_CREATE, "en", ["Not created", "User · taken@example.test"]],
    [
      { ...FAILED_CREATE, action: "role.create", targetType: "role", details: { key: "editors" } },
      "en",
      ["Not created", "Role · editors"],
    ],
    [{ ...FAILED_CREATE, details: {} }, "en", ["Not created", "User"]],
  ];
  expect(cases).toHaveLength(7);
  for (const [log, language, lines] of cases) {
    const sheet = await remount(log, language);
    expect(readFlow(sheet)[2]?.lines).toStrictEqual(lines);
  }
  const unresolvable = await remount({ ...role, target: null });
  expect(unresolvable.querySelector(`${FLOW} [title="${MISSING}"]`)?.textContent).toBe("…deadbeef");
});

it("marks a failed action in the flow and states the reason directly under it", async () => {
  const sheet = await mount(FAILED_CREATE);
  expect(readFlow(sheet).map(({ label, lines }) => [label, ...lines])).toStrictEqual([
    ["Actor", "Grace", "grace@example.test"],
    ["Action", "Create user (failed)"],
    ["Target", "Not created", "User · taken@example.test"],
  ]);
  expect(sheet.querySelector(`${FLOW} li:nth-child(2) .sr-only:last-child`)?.textContent).toBe(
    " (failed)",
  );
  const description = document.getElementById(sheet.getAttribute("aria-describedby") ?? "");
  expect(description?.textContent).toMatch(/^Failed/);
  const reason = description?.nextElementSibling;
  expect(reason?.getAttribute("aria-live")).toBe("polite");
  expect(reason?.textContent).toBe("This email address is already in use.");
  // The change list no longer repeats the reason or the attempt.
  expect(sheet.textContent?.match(/already in use/g)).toHaveLength(1);
  expect(sheet.textContent?.match(/taken@example\.test/g)).toHaveLength(1);
  expect(sheet.textContent).toContain("Nothing changed because the action failed");

  const success = await remount(DISABLE);
  const successDescription = document.getElementById(
    success.getAttribute("aria-describedby") ?? "",
  );
  expect(successDescription?.nextElementSibling?.tagName).toBe("SECTION");
  expect(success.querySelector('[aria-live="polite"]')).toBeNull();
});

it("keeps Technical details collapsed by default, naming its contents in the trigger", async () => {
  const sheet = await mount(DISABLE);
  const trigger = findTechnicalTrigger(sheet);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(trigger.textContent).toBe("Technical detailsRequest ID, IP, device");
  expect(sheet.textContent).not.toContain("request-disable");
  // Close and the trigger are the only focus stops; the flow and the change list hold no controls.
  expect(
    [...sheet.querySelectorAll("button")].map(
      (button) => button.getAttribute("aria-label") ?? button.textContent,
    ),
  ).toStrictEqual(["Close details", "Technical detailsRequest ID, IP, device"]);
});

it("opens Technical details with copyable IDs, the IP and the device", async () => {
  const sheet = await mount(DISABLE);
  const trigger = findTechnicalTrigger(sheet);
  await act(async () => trigger.click());
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(readTechnicalRows(sheet)).toStrictEqual([
    { label: "Actor ID", value: GRACE },
    { label: "Target ID", value: ADA },
    { label: "Request ID", value: "request-disable" },
    { label: "IP address", value: "Not recorded" },
    { label: "Initiating device", value: `Chrome · macOS${CHROME}` },
  ]);
  expect(
    [...sheet.querySelectorAll('button[aria-label^="Copy"]')].map((button) =>
      button.getAttribute("aria-label"),
    ),
  ).toStrictEqual(["Copy Actor ID", "Copy Target ID", "Copy Request ID"]);
  const device = [...sheet.querySelectorAll("dl > div")].at(-1)?.querySelector("dd");
  expect([...(device?.children ?? [])].map((line) => line.textContent)).toStrictEqual([
    "Chrome · macOS",
    CHROME,
  ]);

  // An unparsed agent shows only its raw text; a rejected creation has no target ID.
  const failed = await remount(FAILED_CREATE);
  await act(async () => findTechnicalTrigger(failed).click());
  expect(readTechnicalRows(failed)).toStrictEqual([
    { label: "Actor ID", value: GRACE },
    { label: "Request ID", value: "request-disable" },
    { label: "IP address", value: "203.0.113.7" },
    { label: "Initiating device", value: "Mozilla/5.0 Fixture" },
  ]);

  const unrecorded = await remount({ ...DISABLE, userAgent: null }, "zh-CN");
  await act(async () => findTechnicalTrigger(unrecorded).click());
  expect(readTechnicalRows(unrecorded).slice(-2)).toStrictEqual([
    { label: "IP 地址", value: "未记录" },
    { label: "发起设备", value: "未记录" },
  ]);
});

it("fixes every section's label column at 10rem, so Event information, Changes and Technical details align", async () => {
  const sheet = await mount({
    ...DISABLE,
    details: { ...DISABLE.details, revokedSessionCount: 2 },
  });
  await act(async () => findTechnicalTrigger(sheet).click());
  const lists = [...sheet.querySelectorAll("dl")];
  expect(lists).toHaveLength(3);
  expect(lists.map((list) => list.style.gridTemplateColumns)).toStrictEqual(
    lists.map(() => "repeat(1, 10rem minmax(0, 1fr))"),
  );
});

it("shows anonymous security failure without empty Changes or Actor ID, and keeps initiating metadata", async () => {
  const sheet = await mount({
    ...DISABLE,
    action: "user.signIn",
    actorId: null,
    actorName: null,
    actorEmail: null,
    actorDeleted: false,
    outcome: "failure",
    errorCode: "INVALID_EMAIL_OR_PASSWORD",
    details: {},
  });
  expect(sheet.querySelector("ol")?.textContent).toContain("Not signed in");
  expect(sheet.textContent).not.toContain("No field changed");
  expect([...sheet.querySelectorAll("h3")].some((node) => node.textContent === "Changes")).toBe(
    false,
  );
  await act(async () => findTechnicalTrigger(sheet).click());
  expect(readTechnicalRows(sheet).some((row) => row.label === "Actor ID")).toBe(false);
  expect(readTechnicalRows(sheet).some((row) => row.label === "Initiating device")).toBe(true);
});
it("retains count zero and separately labels the affected device, while legacy missing extras stay omitted", async () => {
  const sheet = await mount({
    ...DISABLE,
    action: "user.revokeSession",
    details: {
      changes: {},
      revokedSessionCount: 0,
      affectedUserAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140",
    },
  });
  expect(sheet.querySelector('section[aria-label="Event information"]')?.textContent).toContain(
    "Sessions signed out0Signed-out deviceFirefox · Windows",
  );
  expect([...sheet.querySelectorAll("h3")].some((node) => node.textContent === "Changes")).toBe(
    false,
  );
  const legacy = await remount({
    ...DISABLE,
    action: "user.revokeSessions",
    details: { changes: {} },
  });
  expect(legacy.querySelector('section[aria-label="Event information"]')).toBeNull();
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
    const sheet = await remount(
      { ...DISABLE, action: "user.resetPassword", details: { twoFactorCleared: cleared } },
      language,
    );
    const entry = [...sheet.querySelectorAll("dl > div")].find(
      (node) => node.querySelector("dt")?.textContent === label,
    );
    expect(entry?.querySelector("dd")?.textContent).toBe(value);
  }
  const legacy = await remount({ ...DISABLE, action: "user.resetPassword", details: {} });
  expect(legacy.querySelector('section[aria-label="Event information"]')).toBeNull();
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
    const englishSheet = await remount({ ...DISABLE, action, details: {} });
    expect(englishSheet.querySelector("h2")?.textContent).toBe(english);
    expect(englishSheet.textContent).not.toContain("No field changed");
    const chineseSheet = await remount({ ...DISABLE, action, details: {} }, "zh-CN");
    expect(chineseSheet.querySelector("h2")?.textContent).toBe(chinese);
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
      log: { ...DISABLE, action: "user.resetPassword", details: { passkeysRemoved: 0 } },
      language: "en",
      title: "Reset sign-in methods",
      entry: ["Passkeys removed", "0"],
    },
    {
      log: { ...DISABLE, action: "user.resetPassword", details: { passkeysRemoved: 2 } },
      language: "zh-CN",
      title: "重设登录方式",
      entry: ["删除的通行密钥数", "2"],
    },
  ] satisfies { log: AuditLog; language: string; title: string; entry: string[] }[];
  expect(cases).toHaveLength(4);
  for (const { log, language, title, entry } of cases) {
    const sheet = await remount(log, language);
    expect(sheet.querySelector("h2")?.textContent).toBe(title);
    const rows = [...sheet.querySelectorAll("section dl > div")].map((row) => [
      row.querySelector("dt")?.textContent,
      row.querySelector("dd")?.textContent,
    ]);
    expect(rows).toContainEqual(entry);
  }
});
