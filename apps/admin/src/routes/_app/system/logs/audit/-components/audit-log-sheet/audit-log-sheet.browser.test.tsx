import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { cleanup, render } from "vitest-browser-react";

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
const FAILED_CREATE: AuditLog = {
  ...DISABLE,
  action: "user.create",
  targetId: null,
  target: null,
  outcome: "failure",
  errorCode: TENON_ERRORS.EMAIL_TAKEN.code,
  isActorDeleted: false,
  ipAddress: "203.0.113.7",
  userAgent: "Mozilla/5.0 Fixture",
  details: { email: "taken@example.test" },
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

// Each flow step as its spoken field name and its visible lines.
function readFlow(sheet: Element) {
  return [...(page.elementLocator(sheet).getByRole("list").first().element()?.children ?? [])].map(
    (step) => {
      const [label, ...lines] = [...(step.children[1]?.children ?? [])];
      return {
        label:
          label &&
          label.getBoundingClientRect().width === 1 &&
          label.getBoundingClientRect().height === 1 &&
          getComputedStyle(label).overflow === "hidden"
            ? label.textContent
            : null,
        lines: lines.map((line) => line.textContent),
      };
    },
  );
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

it("describes the record by its outcome, time and an actor → action → target flow", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={DISABLE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const sheet = page.getByRole("dialog").element();
  expect(page.getByRole("heading", { level: 2 }).element().textContent).toBe("Disable user");
  expect(sheet.getBoundingClientRect().width).toBe(384);
  const description = document.getElementById(sheet.getAttribute("aria-describedby") ?? "");
  expect(description?.tagName).toBe("DIV");
  // A label on the list would replace its steps in the dialog's computed description.
  expect(page.getByRole("list").first().element()?.hasAttribute("aria-label")).toBe(false);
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
  const steps = [
    ...(page.elementLocator(sheet).getByRole("list").first().element()?.children ?? []),
  ];
  // The flow is an ordered list: actor, then action, then target.
  expect(steps[0]?.parentElement?.tagName).toBe("OL");
  expect(steps.map((step) => step.tagName)).toStrictEqual(["LI", "LI", "LI"]);
  // Nodes and rails are drawing only; the actor node shows the name's first character.
  expect(steps.map((step) => step.children[0]?.getAttribute("aria-hidden"))).toStrictEqual([
    "true",
    "true",
    "true",
  ]);
  expect(steps[0]?.children[0]?.textContent).toBe("G");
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
      isDeleted: false,
    },
    isActorDeleted: false,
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
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog(language)}>
        <AuditLogSheet log={log} open onOpenChange={() => {}} finalFocus={() => null} />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const sheet = page.getByRole("dialog").element();
    expect(readFlow(sheet)[2]?.lines).toStrictEqual(lines);
  }
  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{ ...role, target: null }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(page.getByTitle(MISSING).element().textContent).toBe("…deadbeef");
});

it("names a test email's recipient as its target and lists its recipient and language", async () => {
  const testSend: AuditLog = {
    ...DISABLE,
    action: "email.sendTest",
    targetType: "email",
    targetId: null,
    target: null,
    isActorDeleted: false,
    details: { recipient: "delivered@resend.dev", locale: "zh-CN" },
  };
  for (const log of [testSend, { ...testSend, outcome: "failure" as const }]) {
    await cleanup();
    await render(
      <I18nextProvider i18n={await createCatalog("en")}>
        <AuditLogSheet log={log} open onOpenChange={() => {}} finalFocus={() => null} />
      </I18nextProvider>,
    );
    await expect.element(page.getByRole("dialog")).toBeVisible();
    const sheet = page.getByRole("dialog").element();
    expect(readFlow(sheet)[2]?.lines).toStrictEqual(["delivered@resend.dev", "Email"]);
    expect(sheet.textContent).not.toContain("Not created");
    await expect
      .element(page.getByRole("dialog"))
      .toMatchTextContent("ChangesRecipientdelivered@resend.devLanguage中文");
  }
});

it("marks a failed action in the flow and states the reason directly under it", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={FAILED_CREATE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const sheet = page.getByRole("dialog").element();
  expect(readFlow(sheet).map(({ label, lines }) => [label, ...lines])).toStrictEqual([
    ["Actor", "Grace", "grace@example.test"],
    ["Action", "Create user (failed)"],
    ["Target", "Not created", "User · taken@example.test"],
  ]);
  const suffix = page.getByText("(failed)", { exact: true }).element();
  expect(suffix.textContent).toBe(" (failed)");
  expect(suffix.getBoundingClientRect().width).toBe(1);
  expect(suffix.getBoundingClientRect().height).toBe(1);
  expect(getComputedStyle(suffix).overflow).toBe("hidden");
  const description = document.getElementById(sheet.getAttribute("aria-describedby") ?? "");
  expect(description?.textContent).toMatch(/^Failed/);
  const reason = description?.nextElementSibling;
  expect(reason?.getAttribute("aria-live")).toBe("polite");
  expect(reason?.textContent).toBe("This email address is already in use.");
  // The change list no longer repeats the reason or the attempt.
  expect(sheet.textContent?.match(/already in use/g)).toHaveLength(1);
  expect(sheet.textContent?.match(/taken@example\.test/g)).toHaveLength(1);
  expect(sheet.textContent).toContain("Nothing changed because the action failed");

  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={DISABLE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const success = page.getByRole("dialog").element();
  const successDescription = document.getElementById(
    success.getAttribute("aria-describedby") ?? "",
  );
  expect(successDescription?.nextElementSibling?.tagName).toBe("SECTION");
  expect(success.querySelector('[aria-live="polite"]')).toBeNull();
});

it("keeps Technical details collapsed by default, naming its contents in the trigger", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={DISABLE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const sheet = page.getByRole("dialog").element();
  const trigger = findTechnicalTrigger(sheet);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(trigger.textContent).toBe("Technical detailsRequest ID, IP, device");
  expect(sheet.textContent).not.toContain("request-disable");
  // Close and the trigger are the only focus stops; the flow and the change list hold no controls.
  expect(
    [...page.elementLocator(sheet).getByRole("button").elements()].map(
      (button) => button.getAttribute("aria-label") ?? button.textContent,
    ),
  ).toStrictEqual(["Close details", "Technical detailsRequest ID, IP, device"]);
});

it("opens Technical details with copyable IDs, the IP and the device", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={DISABLE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const sheet = page.getByRole("dialog").element();
  const trigger = findTechnicalTrigger(sheet);
  await userEvent.click(trigger);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(readTechnicalRows(sheet)).toStrictEqual([
    { label: "Actor ID", value: GRACE },
    { label: "Target ID", value: ADA },
    { label: "Request ID", value: "request-disable" },
    { label: "IP address", value: "Not recorded" },
    { label: "Initiating device", value: `Chrome · macOS${CHROME}` },
  ]);
  expect(
    [...page.elementLocator(sheet).getByRole("button", { name: /^Copy/ }).elements()].map(
      (button) => button.getAttribute("aria-label"),
    ),
  ).toStrictEqual(["Copy Actor ID", "Copy Target ID", "Copy Request ID"]);
  const device = page.getByRole("definition").elements().at(-1);
  expect([...(device?.children ?? [])].map((line) => line.textContent)).toStrictEqual([
    "Chrome · macOS",
    CHROME,
  ]);

  // An unparsed agent shows only its raw text; a rejected creation has no target ID.
  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet log={FAILED_CREATE} open onOpenChange={() => {}} finalFocus={() => null} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const failed = page.getByRole("dialog").element();
  await userEvent.click(findTechnicalTrigger(failed));
  expect(readTechnicalRows(failed)).toStrictEqual([
    { label: "Actor ID", value: GRACE },
    { label: "Request ID", value: "request-disable" },
    { label: "IP address", value: "203.0.113.7" },
    { label: "Initiating device", value: "Mozilla/5.0 Fixture" },
  ]);

  await cleanup();
  await render(
    <I18nextProvider i18n={await createCatalog("zh-CN")}>
      <AuditLogSheet
        log={{ ...DISABLE, userAgent: null }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const unrecorded = page.getByRole("dialog").element();
  await userEvent.click(findTechnicalTrigger(unrecorded));
  expect(readTechnicalRows(unrecorded).slice(-2)).toStrictEqual([
    { label: "IP 地址", value: "未记录" },
    { label: "发起设备", value: "未记录" },
  ]);
});

it("fixes every section's label column at 10rem, so Event information, Changes and Technical details align", async () => {
  await render(
    <I18nextProvider i18n={await createCatalog("en")}>
      <AuditLogSheet
        log={{
          ...DISABLE,
          details: { ...DISABLE.details, revokedSessionCount: 2 },
        }}
        open
        onOpenChange={() => {}}
        finalFocus={() => null}
      />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  const sheet = page.getByRole("dialog").element();
  await userEvent.click(findTechnicalTrigger(sheet));
  const lists = [...sheet.querySelectorAll("dl")];
  expect(lists).toHaveLength(3);
  const terms = page.getByRole("term").elements();
  const definitions = page.getByRole("definition").elements();
  const left = definitions[0]?.getBoundingClientRect().left;
  expect(terms.length).toBeGreaterThan(2);
  terms.forEach((term) => expect(term.getBoundingClientRect().width).toBe(160));
  definitions.forEach((definition) => expect(definition.getBoundingClientRect().left).toBe(left));
});
