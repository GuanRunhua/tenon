import type { Logger } from "#/infra/log/logger.factory.ts";
import type { SendMail } from "#/infra/mail/types/mail.types.ts";

// Development and test only: configuration rejects this provider in production, because each
// message carries an email address and, for password reset, a live token.
export function createLogMailProvider(log: Logger): SendMail {
  return (message) => {
    log.info("Mail message", { to: message.to, subject: message.subject, text: message.text });
    return Promise.resolve();
  };
}
