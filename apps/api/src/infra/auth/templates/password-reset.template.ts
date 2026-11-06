import type { EmailMessage } from "#/infra/email/types/email.types.ts";

// Placeholder English copy until the i18n decision. Better Auth's reset link expires after its
// default token lifetime of one hour.
export function createPasswordResetMessage(to: string, url: string): EmailMessage {
  return {
    to,
    subject: "Reset your password",
    text: [
      "Open this link within one hour to choose a new password:",
      "",
      url,
      "",
      "If you did not ask to reset your password, ignore this message.",
    ].join("\n"),
  };
}
