import { beforeAll, expect, it } from "vite-plus/test";

import type { EmailEventInput } from "#/infra/email/types/email.types.ts";
import { createEmailMessage } from "#test/email-message.ts";
import { createTestRuntime } from "#test/runtime.ts";

import { recordEmailEvent } from "./email-event.service.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("records an event under the tagged message once and leaves the message unchanged", async () => {
  const message = await createEmailMessage(runtime.db);
  const event = createEvent({
    emailMessageId: message.id,
    type: "bounced",
    reason: "Mailbox full",
  });
  expect(await recordEmailEvent(runtime.db, event)).toBe("recorded");
  expect(await recordEmailEvent(runtime.db, event)).toBe("duplicate");
  expect(
    await runtime.db.query.emailEvents.findMany({
      columns: { providerEventId: true, type: true, occurredAt: true, reason: true },
      where: { emailMessageId: message.id },
    }),
  ).toStrictEqual([
    {
      providerEventId: event.providerEventId,
      type: "bounced",
      occurredAt: event.occurredAt,
      reason: "Mailbox full",
    },
  ]);
  expect(
    await runtime.db.query.emailMessages.findFirst({
      columns: { status: true },
      where: { id: message.id },
    }),
  ).toStrictEqual({ status: "sent" });
});

it("finds the message by the provider's ID when the tag is absent or names no record", async () => {
  const providerMessageId = crypto.randomUUID();
  const message = await createEmailMessage(runtime.db, { providerMessageId });
  const events = [
    createEvent({ providerMessageId }),
    createEvent({ emailMessageId: crypto.randomUUID(), providerMessageId }),
  ];
  expect(events).toHaveLength(2);
  for (const event of events) {
    expect(await recordEmailEvent(runtime.db, event)).toBe("recorded");
  }
  expect(
    await runtime.db.query.emailEvents.findMany({
      columns: { id: true },
      where: { emailMessageId: message.id },
    }),
  ).toHaveLength(2);
});

it("stores nothing for an event that matches no message", async () => {
  const event = createEvent({ emailMessageId: crypto.randomUUID() });
  expect(await recordEmailEvent(runtime.db, event)).toBe("unmatched");
  expect(
    await runtime.db.query.emailEvents.findMany({
      columns: { id: true },
      where: { providerEventId: event.providerEventId },
    }),
  ).toStrictEqual([]);
});

function createEvent(overrides: Partial<EmailEventInput>): EmailEventInput {
  return {
    providerEventId: `msg_${crypto.randomUUID()}`,
    type: "delivered",
    occurredAt: new Date("2026-11-11T08:00:00.000Z"),
    emailMessageId: undefined,
    providerMessageId: crypto.randomUUID(),
    reasonType: null,
    reasonSubType: null,
    reason: null,
    ...overrides,
  };
}
