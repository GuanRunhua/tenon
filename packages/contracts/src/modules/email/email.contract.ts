import { access } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";

import { EMAIL_POLICIES } from "./constants/email-policies.constants.ts";
import { emailMessageSearchConfig } from "./factories/email-message-search.factory.ts";

// The delivery log grows with every email, so it pages by cursor only, like the operation log.
export const emailContract = {
  listMessages: base
    .meta(access(EMAIL_POLICIES.listMessages))
    .input(emailMessageSearchConfig.cursorInput)
    .output(emailMessageSearchConfig.cursorOutput),
};
