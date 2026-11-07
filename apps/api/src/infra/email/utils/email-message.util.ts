import type { EmailMessage } from "#/infra/email/types/email.types.ts";
import { emailTemplates, renderEmail } from "@tenon/email-templates";
import type { EmailTemplateKey } from "@tenon/email-templates";

export function createEmailMessage<Key extends EmailTemplateKey>(
  key: Key,
  input: Parameters<typeof renderEmail<Key>>[1] & {
    to: string;
    userId: string | null;
  },
): EmailMessage {
  return {
    templateKey: key,
    templateContentHash: emailTemplates[key].contentHash,
    locale: input.locale,
    to: input.to,
    userId: input.userId,
    ...renderEmail(key, input),
  };
}
