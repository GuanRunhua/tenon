import type { EmailTemplateKey } from "@tenon/email-templates";

export const EMAIL_DELIVERY_BUDGET_MS = 25_000;
export const EMAIL_ATTEMPT_TIMEOUT_MS = 8_000;
export const EMAIL_MAX_ATTEMPTS = 3;
export const EMAIL_RETRY_DELAYS_MS = [1_000, 3_000] as const;

export const EMAIL_THROTTLES: Partial<
  Record<EmailTemplateKey, readonly { withinSeconds: number; limit: number }[]>
> = {
  "auth.password-reset": [
    { withinSeconds: 60, limit: 1 },
    { withinSeconds: 3_600, limit: 5 },
  ],
};
