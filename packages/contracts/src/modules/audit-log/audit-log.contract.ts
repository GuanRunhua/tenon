import { access } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";

import { AUDIT_LOG_POLICIES } from "./constants/audit-log-policies.constants.ts";
import { auditLogSearchConfig } from "./factories/audit-log-search.factory.ts";

// The log grows without bound, so the list pages by cursor only; offset requests are invalid input.
export const auditLogContract = {
  list: base
    .meta(access(AUDIT_LOG_POLICIES.list))
    .input(auditLogSearchConfig.cursorInput)
    .output(auditLogSearchConfig.cursorOutput),
};
