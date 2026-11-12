import { createHmac } from "node:crypto";

export const RESEND_WEBHOOK_SECRET = `whsec_${Buffer.from("tenon-test-webhook-signing-secret").toString("base64")}`;

// Signs a body the way Resend does: Standard Webhooks, HMAC-SHA256 over "id.timestamp.body".
export function signResendWebhook(
  body: string,
  { id = `msg_${crypto.randomUUID()}`, timestamp = Math.floor(Date.now() / 1000) } = {},
) {
  const key = Buffer.from(RESEND_WEBHOOK_SECRET.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return new Headers({
    "content-type": "application/json",
    "svix-id": id,
    "svix-timestamp": String(timestamp),
    "svix-signature": `v1,${signature}`,
  });
}

// A Resend delivery event for one message; `data` overrides add tags or a reason object.
export function createResendEvent(type: string, data: Record<string, unknown> = {}) {
  return JSON.stringify({
    type,
    created_at: "2026-11-11T08:00:00.000Z",
    data: {
      created_at: "2026-11-11T07:59:58.000Z",
      email_id: crypto.randomUUID(),
      from: "Tenon <no-reply@example.test>",
      to: ["person@example.test"],
      subject: "Reset your password",
      ...data,
    },
  });
}
