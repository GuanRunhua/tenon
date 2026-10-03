import type { MailMessage } from "#/infra/mail/types/mail.types.ts";

// Placeholder English copy until the i18n decision. Better Auth's reset link expires after its
// default token lifetime of one hour.
export function createPasswordResetMessage(to: string, url: string): MailMessage {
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
