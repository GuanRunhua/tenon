import { os } from "#/infra/orpc/orpc.base.ts";
import { createAuditRequest } from "#/modules/audit-log/utils/audit-request.util.ts";

import { listEmailMessages } from "./services/email-message-list.service.ts";
import {
  getEmailTemplate,
  getEmailTemplatePreview,
  listEmailTemplates,
} from "./services/email-template.service.ts";
import { sendTestEmail } from "./services/email-test.service.ts";

// Reading the delivery log and the templates is not a management write, so it records no audit
// entry; a test send is audited.
export const emailRouter = {
  listMessages: os.email.listMessages.handler(({ context, input }) =>
    listEmailMessages(context.db, input, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
  listTemplates: os.email.listTemplates.handler(({ context, input }) =>
    listEmailTemplates(context.db, context.config, input),
  ),
  getTemplate: os.email.getTemplate.handler(({ context, input }) =>
    getEmailTemplate(context.db, input, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
  getTemplatePreview: os.email.getTemplatePreview.handler(({ context, input }) =>
    getEmailTemplatePreview(context.db, context.config, input),
  ),
  sendTestEmail: os.email.sendTestEmail.handler(({ context, input }) =>
    sendTestEmail(
      context.db,
      context.sendEmail,
      context.config,
      createAuditRequest(context),
      context.actor,
      input,
    ),
  ),
};
