import { access } from "#/common/utils/access.util.ts";
import { idempotency } from "#/common/utils/idempotency.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { rpcErrorDataSchema } from "#/errors/schemas/rpc-error.schema.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { EMAIL_POLICIES } from "./constants/email-policies.constants.ts";
import { emailMessageSearchConfig } from "./factories/email-message-search.factory.ts";
import { emailTemplateSearchConfig } from "./factories/email-template-search.factory.ts";
import {
  getEmailTemplateContentInputSchema,
  getEmailTemplateContentOutputSchema,
} from "./schemas/get-email-template-content.schema.ts";
import {
  getEmailTemplateInputSchema,
  getEmailTemplateOutputSchema,
} from "./schemas/get-email-template.schema.ts";
import {
  sendTestEmailInputSchema,
  sendTestEmailOutputSchema,
} from "./schemas/send-test-email.schema.ts";

// The delivery log grows with every email, so it pages by cursor only, like the operation log.
// The template list holds one row per template key, so it pages by offset over all of them.
export const emailContract = {
  listMessages: base
    .meta(access(EMAIL_POLICIES.listMessages))
    .input(emailMessageSearchConfig.cursorInput)
    .output(emailMessageSearchConfig.cursorOutput),
  listTemplates: base
    .meta(access(EMAIL_POLICIES.listTemplates))
    .input(emailTemplateSearchConfig.offsetInput)
    .output(emailTemplateSearchConfig.offsetOutput),
  getTemplate: base
    .meta(access(EMAIL_POLICIES.getTemplate))
    .input(getEmailTemplateInputSchema)
    .output(getEmailTemplateOutputSchema),
  getTemplateContent: base
    .meta(access(EMAIL_POLICIES.getTemplateContent))
    .input(getEmailTemplateContentInputSchema)
    .output(getEmailTemplateContentOutputSchema),
  sendTestEmail: base
    .meta(access(EMAIL_POLICIES.sendTestEmail), idempotency("required"))
    .errors({
      [TENON_ERRORS.EMAIL_UNAVAILABLE.code]: {
        message: TENON_ERRORS.EMAIL_UNAVAILABLE.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.EMAIL_DELIVERY_FAILED.code]: {
        message: TENON_ERRORS.EMAIL_DELIVERY_FAILED.message,
        data: rpcErrorDataSchema,
      },
      [TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.code]: {
        message: TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.message,
        data: rpcErrorDataSchema,
      },
    })
    .input(sendTestEmailInputSchema)
    .output(sendTestEmailOutputSchema),
};
