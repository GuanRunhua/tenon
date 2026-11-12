import { Resend } from "resend";
import { z } from "zod";

import type { Config } from "#/infra/config/schemas/config.schema.ts";
import { EMAIL_MESSAGE_ID_TAG } from "#/infra/email/constants/email-delivery.constants.ts";
import type { ReadEmailWebhook } from "#/infra/email/types/email.types.ts";
import type { EmailEventType } from "@tenon/contracts";

// Resend's event names for the delivery events Tenon stores; every other type is ignored.
const RESEND_EVENT_TYPES = new Map<string, EmailEventType>([
  ["email.sent", "sent"],
  ["email.delivered", "delivered"],
  ["email.delivery_delayed", "delivery-delayed"],
  ["email.bounced", "bounced"],
  ["email.complained", "complained"],
  ["email.failed", "delivery-failed"],
  ["email.suppressed", "suppressed"],
]);
const resendEnvelopeSchema = z.object({ type: z.string() });
// The SDK's event types are not a runtime guarantee, so the fields Tenon reads are parsed here.
const resendEmailEventSchema = z.object({
  created_at: z.iso.datetime({ offset: true }),
  data: z.object({
    email_id: z.string().min(1),
    tags: z.record(z.string(), z.string()).optional(),
    bounce: z.object({ type: z.string(), subType: z.string(), message: z.string() }).optional(),
    failed: z.object({ reason: z.string() }).optional(),
    suppressed: z.object({ type: z.string(), message: z.string() }).optional(),
  }),
});

// undefined unless Resend delivers the email and its webhook signing secret is configured. The
// reader verifies the Svix signature before it trusts any field of the payload.
export function createResendWebhookReader(config: Config): ReadEmailWebhook | undefined {
  if (config.EMAIL_PROVIDER !== "resend" || config.RESEND_WEBHOOK_SECRET === undefined) {
    return undefined;
  }
  const client = new Resend(config.RESEND_API_KEY);
  const webhookSecret = config.RESEND_WEBHOOK_SECRET;
  return (rawBody, headers) => {
    const id = headers.get("svix-id");
    const timestamp = headers.get("svix-timestamp");
    const signature = headers.get("svix-signature");
    if (id === null || timestamp === null || signature === null) {
      return { outcome: "rejected" };
    }
    let payload: unknown;
    try {
      payload = client.webhooks.verify({
        payload: rawBody,
        headers: { id, timestamp, signature },
        webhookSecret,
      });
    } catch {
      // A wrong signature and a timestamp outside the tolerance are the same answer to the caller.
      return { outcome: "rejected" };
    }
    const envelope = resendEnvelopeSchema.safeParse(payload);
    if (!envelope.success) {
      return { outcome: "ignored", type: "unknown" };
    }
    const type = RESEND_EVENT_TYPES.get(envelope.data.type);
    const body = resendEmailEventSchema.safeParse(payload);
    if (type === undefined || !body.success) {
      return { outcome: "ignored", type: envelope.data.type };
    }
    const email = body.data.data;
    const messageId = z.uuid().safeParse(email.tags?.[EMAIL_MESSAGE_ID_TAG]);
    return {
      outcome: "event",
      event: {
        providerEventId: id,
        type,
        occurredAt: new Date(body.data.created_at),
        emailMessageId: messageId.success ? messageId.data : undefined,
        providerMessageId: email.email_id,
        // Provider prose is stored for display only, so it is cut to the column limits.
        reasonType: (email.bounce?.type ?? email.suppressed?.type)?.slice(0, 64) ?? null,
        reasonSubType: email.bounce?.subType.slice(0, 64) ?? null,
        reason:
          (email.bounce?.message ?? email.failed?.reason ?? email.suppressed?.message)?.slice(
            0,
            1000,
          ) ?? null,
      },
    };
  };
}
