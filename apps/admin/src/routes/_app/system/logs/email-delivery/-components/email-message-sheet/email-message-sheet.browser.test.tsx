import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { I18nextProvider } from "react-i18next";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { EmailMessage } from "@tenon/contracts";

import { EmailMessageSheet } from "./email-message-sheet.tsx";

const BOUNCED: EmailMessage = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  createdAt: "2026-11-10T08:30:15.000Z",
  finishedAt: "2026-11-10T08:30:16.000Z",
  recipient: "ada@example.test",
  userId: "019a17e4-3c4b-7000-8000-00000000a0a1",
  userName: "Ada",
  isUserDeleted: true,
  templateKey: "user.welcome",
  templateContentHash: "0123456789abcdef0123456789abcdef",
  locale: "zh-CN",
  status: "bounced",
  sendStatus: "sent",
  failureKind: null,
  failureCode: null,
  attempts: 1,
  providerMessageId: "resend-email-1",
  requestId: "request-welcome",
  commitHash: "abc1234",
  idempotencyKey: "email/019a17e4-3c4b-7000-8000-000000000031",
  events: [
    {
      type: "sent",
      occurredAt: "2026-11-10T08:30:17.000Z",
      reasonType: null,
      reasonSubType: null,
      reason: null,
    },
    {
      type: "bounced",
      occurredAt: "2026-11-10T08:30:20.000Z",
      reasonType: "Permanent",
      reasonSubType: "Suppressed",
      reason: "The recipient's mailbox does not exist.",
    },
  ],
};

async function renderSheet(message: EmailMessage) {
  await page.viewport(1280, 800);
  const i18n = createI18n();
  await i18n.loadNamespaces("email");
  // The template version links to the template's page, so the Sheet renders inside a router.
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <EmailMessageSheet message={message} open onOpenChange={() => {}} finalFocus={() => null} />
      ),
    }),
    history: createMemoryHistory(),
  });
  await router.load();
  await render(
    <I18nextProvider i18n={i18n}>
      <RouterProvider router={router} />
    </I18nextProvider>,
  );
  await expect.element(page.getByRole("dialog")).toBeVisible();
  return page.getByRole("dialog");
}

// Each row of a description list as its label and its value.
function readRows(list: Element | null | undefined) {
  return [...(list?.querySelectorAll(":scope > div") ?? [])].map((row) => ({
    label: row.querySelector("dt")?.textContent,
    value: row.querySelector("dd")?.textContent,
  }));
}

it("shows the status, the send result and each delivery event with its time and bounce reason", async () => {
  const sheet = await renderSheet(BOUNCED);
  const description = document.getElementById(
    sheet.element().getAttribute("aria-describedby") ?? "",
  );
  expect(description?.textContent).toMatch(/^Bounced.*\d{2}:\d{2}:15/);
  const lists = sheet.getByRole("definition").elements()[0]?.closest("dl");
  expect(readRows(lists).slice(0, 5)).toStrictEqual([
    { label: "Recipient", value: "ada@example.test" },
    { label: "User", value: "AdaDeleted" },
    { label: "Template", value: "Welcome" },
    { label: "Template version", value: "01234567" },
    { label: "Language", value: "中文" },
  ]);
  await expect
    .element(sheet.getByRole("link", { name: "01234567" }))
    .toHaveAttribute(
      "href",
      `/system/email-templates/user.welcome?version=${BOUNCED.templateContentHash}`,
    );
  await expect.element(sheet).toMatchTextContent("Send statusSubmitted");
  // The timeline holds the Sheet's only list items: events oldest first.
  const events = sheet.getByRole("listitem").elements();
  expect(
    events.map((event) => event.querySelector("time")?.getAttribute("datetime")),
  ).toStrictEqual(BOUNCED.events.map((event) => event.occurredAt));
  expect(events[0]?.textContent).toMatch(/^Sent.*:17\D*$/);
  expect(events[1]?.textContent).toMatch(
    /^Bounced.*:20.*Permanent \/ SuppressedThe recipient's mailbox does not exist\.$/,
  );
});

it("says when a record has no delivery events", async () => {
  const sheet = await renderSheet({ ...BOUNCED, status: "submitted", events: [] });
  await expect.element(sheet).toMatchTextContent("Delivery eventsNo delivery events");
  await expect.element(sheet.getByRole("listitem")).not.toBeInTheDocument();
});

it("keeps Technical details collapsed and reveals the four copyable identifiers", async () => {
  const sheet = await renderSheet(BOUNCED);
  const trigger = sheet.getByRole("button", { name: /^Technical details/ });
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  expect(sheet.element().textContent).not.toContain(BOUNCED.idempotencyKey);
  await userEvent.click(trigger);
  await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
  const panel = document.getElementById(trigger.element().getAttribute("aria-controls") ?? "");
  expect(readRows(panel?.querySelector("dl"))).toStrictEqual([
    { label: "Resend email ID", value: "resend-email-1" },
    { label: "Request ID", value: "request-welcome" },
    { label: "Commit", value: "abc1234" },
    { label: "Idempotency key", value: BOUNCED.idempotencyKey },
  ]);
  expect(
    sheet
      .getByRole("button", { name: /^Copy/ })
      .elements()
      .map((button) => button.getAttribute("aria-label")),
  ).toStrictEqual([
    "Copy Resend email ID",
    "Copy Request ID",
    "Copy Commit",
    "Copy Idempotency key",
  ]);
});
