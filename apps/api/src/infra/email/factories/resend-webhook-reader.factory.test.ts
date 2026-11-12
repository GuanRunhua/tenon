import { expect, it } from "vite-plus/test";

import { loadConfig } from "#/infra/config/config.loader.ts";
import {
  createResendEvent,
  RESEND_WEBHOOK_SECRET,
  signResendWebhook,
} from "#test/resend-webhook.ts";

import { createResendWebhookReader } from "./resend-webhook-reader.factory.ts";

const SOURCE = {
  DATABASE_URL: "postgresql://localhost/unused",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "test",
  APP_COMMIT: "test",
  APP_ENV: "test",
};
const RESEND = {
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "a@example.test",
};

function createReader() {
  const read = createResendWebhookReader(
    loadConfig({ ...SOURCE, ...RESEND, RESEND_WEBHOOK_SECRET }),
  );
  if (!read) {
    throw new Error("Expected a webhook reader");
  }
  return read;
}

it("exists only when Resend delivers the email and its webhook secret is set", () => {
  expect(createResendWebhookReader(loadConfig({ ...SOURCE, ...RESEND }))).toBeUndefined();
  expect(
    createResendWebhookReader(
      loadConfig({ ...SOURCE, EMAIL_PROVIDER: "log", RESEND_WEBHOOK_SECRET }),
    ),
  ).toBeUndefined();
  expect(createReader()).toBeTypeOf("function");
});

it("rejects a missing header, a body that was changed, and a timestamp outside the tolerance", () => {
  const read = createReader();
  const body = createResendEvent("email.delivered");
  expect(read(body, signResendWebhook(body)).outcome).toBe("event");
  const names = ["svix-id", "svix-timestamp", "svix-signature"];
  expect(names).toHaveLength(3);
  for (const name of names) {
    const headers = signResendWebhook(body);
    headers.delete(name);
    expect(read(body, headers)).toStrictEqual({ outcome: "rejected" });
  }
  expect(read(`${body} `, signResendWebhook(body))).toStrictEqual({ outcome: "rejected" });
  const stale = Math.floor(Date.now() / 1000) - 3600;
  expect(read(body, signResendWebhook(body, { timestamp: stale }))).toStrictEqual({
    outcome: "rejected",
  });
});

it("maps the seven stored types and reads the record tag, the provider ID and the reason", () => {
  const read = createReader();
  const types = [
    ["email.sent", "sent"],
    ["email.delivered", "delivered"],
    ["email.delivery_delayed", "delivery-delayed"],
    ["email.bounced", "bounced"],
    ["email.complained", "complained"],
    ["email.failed", "delivery-failed"],
    ["email.suppressed", "suppressed"],
  ];
  expect(types).toHaveLength(7);
  for (const [resendType, type] of types) {
    const body = createResendEvent(resendType ?? "");
    expect(read(body, signResendWebhook(body))).toMatchObject({
      outcome: "event",
      event: { type },
    });
  }
  const emailMessageId = crypto.randomUUID();
  const bounced = createResendEvent("email.bounced", {
    email_id: "resend-email-id",
    tags: { email_message_id: emailMessageId },
    bounce: { type: "Permanent", subType: "Suppressed", message: "m".repeat(1200) },
  });
  expect(read(bounced, signResendWebhook(bounced, { id: "msg_bounced" }))).toStrictEqual({
    outcome: "event",
    event: {
      providerEventId: "msg_bounced",
      type: "bounced",
      occurredAt: new Date("2026-11-11T08:00:00.000Z"),
      emailMessageId,
      providerMessageId: "resend-email-id",
      reasonType: "Permanent",
      reasonSubType: "Suppressed",
      reason: "m".repeat(1000),
    },
  });
  const failed = createResendEvent("email.failed", {
    tags: { email_message_id: "not-a-uuid" },
    failed: { reason: "reached_daily_quota" },
  });
  expect(read(failed, signResendWebhook(failed))).toMatchObject({
    event: { emailMessageId: undefined, reasonType: null, reason: "reached_daily_quota" },
  });
  const suppressed = createResendEvent("email.suppressed", {
    suppressed: { type: "OnAccountSuppressionList", message: "Address is suppressed" },
  });
  expect(read(suppressed, signResendWebhook(suppressed))).toMatchObject({
    event: {
      emailMessageId: undefined,
      reasonType: "OnAccountSuppressionList",
      reasonSubType: null,
      reason: "Address is suppressed",
    },
  });
});

it("ignores a signed event of another type and a stored type whose payload is malformed", () => {
  const read = createReader();
  const clicked = createResendEvent("email.clicked", {
    click: { link: "https://admin.example.test/reset-password?token=secret" },
  });
  expect(read(clicked, signResendWebhook(clicked))).toStrictEqual({
    outcome: "ignored",
    type: "email.clicked",
  });
  const contact = JSON.stringify({ type: "contact.created", created_at: "now", data: {} });
  expect(read(contact, signResendWebhook(contact))).toStrictEqual({
    outcome: "ignored",
    type: "contact.created",
  });
  const malformed = JSON.stringify({ type: "email.delivered", data: { email_id: "" } });
  expect(read(malformed, signResendWebhook(malformed))).toStrictEqual({
    outcome: "ignored",
    type: "email.delivered",
  });
  const untyped = JSON.stringify({ data: {} });
  expect(read(untyped, signResendWebhook(untyped))).toStrictEqual({
    outcome: "ignored",
    type: "unknown",
  });
});
