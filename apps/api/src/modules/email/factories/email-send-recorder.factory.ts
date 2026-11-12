import type { DbExecutor } from "#/infra/db/db.factory.ts";
import type { EmailSendRecorder } from "#/infra/email/types/email.types.ts";
import {
  beginEmailMessage,
  finishEmailMessage,
} from "#/modules/email/services/email-message.service.ts";
import { ensureEmailTemplateVersion } from "#/modules/email/services/email-template-version.service.ts";
import type { EmailTemplateKey } from "@tenon/contracts";
import { emailTemplates } from "@tenon/email-templates";

export function createEmailSendRecorder(db: DbExecutor, commitHash: string): EmailSendRecorder {
  return {
    ensureTemplateVersion: (message) => {
      const template = emailTemplates[message.templateKey];
      return ensureEmailTemplateVersion(db, {
        templateKey: message.templateKey,
        contentHash: message.templateContentHash,
        hashFormat: template.hashFormat,
        content: template.content,
        variables: template.jsonSchema,
      });
    },
    begin: (message, options) => {
      const input = {
        idempotencyKey: options.idempotencyKey,
        // Contracts list the keys the delivery log may show; a template missing there fails here.
        templateKey: message.templateKey satisfies EmailTemplateKey,
        templateContentHash: message.templateContentHash,
        locale: message.locale,
        userId: message.userId,
        recipient: message.to,
        commitHash,
        requestId: options.requestId,
      };
      if (options.throttle && message.userId !== null) {
        return beginEmailMessage(db, {
          ...input,
          userId: message.userId,
          throttle: options.throttle,
        });
      }
      return beginEmailMessage(db, input);
    },
    finish: (id, outcome) => finishEmailMessage(db, id, outcome),
  };
}
