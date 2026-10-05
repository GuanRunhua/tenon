import type { MailMessage } from "#/infra/mail/types/mail.types.ts";

// A pending account uses the reset token to choose its first password without emailing a secret.
export function createPasswordSetupMessage(to: string, url: string): MailMessage {
  return {
    to,
    subject: "Set your Tenon password",
    text: [
      "Open this link within one hour to set your Tenon password:",
      "",
      url,
      "",
      "If you did not expect this message, ignore it.",
    ].join("\n"),
  };
}
