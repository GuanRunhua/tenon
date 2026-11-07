import type { EmailProvider } from "#/infra/email/types/email.types.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

// Development and test only: configuration rejects this provider in production, because each
// message carries an email address and, for password reset, a live token.
export function createLogEmailProvider(log: Logger): EmailProvider {
  return {
    idempotent: false,
    attempt: async (message, options) => {
      log.info("Email message", { text: message.text });
      return { ok: true, providerMessageId: options.idempotencyKey };
    },
  };
}
