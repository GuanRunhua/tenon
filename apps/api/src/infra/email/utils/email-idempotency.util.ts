import { z } from "zod";

import type { EmailMessage, EmailSendOptions } from "#/infra/email/types/email.types.ts";

const callerKeySchema = z.string().regex(/^[\x21-\x7e]{1,256}$/);

// Delivery and replay derive the same provider key from the selected recipient identity.
export async function createEmailIdempotencyKey(
  message: { templateKey: EmailMessage["templateKey"]; recipient: string },
  options?: EmailSendOptions,
): Promise<string> {
  if (options?.idempotencyKey === undefined) {
    return `email/${crypto.randomUUID()}`;
  }
  const callerKey = callerKeySchema.parse(options.idempotencyKey);
  const value = JSON.stringify([
    options.actor.id,
    options.actor.procedure,
    callerKey,
    message.templateKey,
    message.recipient,
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
