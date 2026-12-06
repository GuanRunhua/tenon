import type { CurrentEmailTemplateKey } from "@tenon/email-templates";

export const EMAIL_DELIVERY_BUDGET_MS = 25_000;
export const EMAIL_ATTEMPT_TIMEOUT_MS = 8_000;
export const EMAIL_MAX_ATTEMPTS = 3;
export const EMAIL_RETRY_DELAYS_MS = [1_000, 3_000] as const;
// The provider tag that carries the delivery log entry's ID out with the message and back with its events.
export const EMAIL_MESSAGE_ID_TAG = "email_message_id";

export const EMAIL_THROTTLES: Partial<
  Record<CurrentEmailTemplateKey, readonly { withinSeconds: number; limit: number }[]>
> = {
  "auth.password-reset": [
    { withinSeconds: 60, limit: 1 },
    { withinSeconds: 3_600, limit: 5 },
  ],
};
