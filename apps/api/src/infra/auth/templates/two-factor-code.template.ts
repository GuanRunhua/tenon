import type { EmailMessage } from "#/infra/email/types/email.types.ts";

// Native email codes expire after three minutes; delivery follows the configured mail provider.
export function createTwoFactorCodeMessage(to: string, code: string): EmailMessage {
  return {
    to,
    subject: "Your Tenon verification code",
    text: `Your Tenon verification code is ${code}.\n\nIt expires in three minutes. If you did not request it, ignore this message.`,
  };
}
