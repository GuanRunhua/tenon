import { access } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";

import { AUDIT_LOG_POLICIES } from "./constants/audit-log-policies.constants.ts";
import { auditLogSearchConfig } from "./factories/audit-log-search.factory.ts";
import {
  getAuditTargetInputSchema,
  getAuditTargetOutputSchema,
} from "./schemas/get-audit-target.schema.ts";

// The log grows without bound, so the list pages by cursor only; offset requests are invalid input.
export const auditLogContract = {
  list: base
    .meta(access(AUDIT_LOG_POLICIES.list))
    .input(auditLogSearchConfig.cursorInput)
    .output(auditLogSearchConfig.cursorOutput),
  // The scope's name is read on its own, so a filter that leaves only records stored on the
  // other side of a membership still names it.
  getTarget: base
    .meta(access(AUDIT_LOG_POLICIES.getTarget))
    .input(getAuditTargetInputSchema)
    .output(getAuditTargetOutputSchema),
};
