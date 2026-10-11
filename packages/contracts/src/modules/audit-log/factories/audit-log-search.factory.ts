import { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import { auditLogSchema } from "#/modules/audit-log/schemas/audit-log.schema.ts";

const auditTargetScopeSchema = z.object({ targetId: z.uuid().optional() });
const baseAuditLogSearchConfig = createSearchConfig({
  item: auditLogSchema,
  fields: {
    occurredAt: { valueType: VALUE_TYPES.DATE_TIME, search: true, sort: true },
    action: { valueType: VALUE_TYPES.ENUM, search: true },
    targetType: { valueType: VALUE_TYPES.ENUM, search: true },
    outcome: { valueType: VALUE_TYPES.ENUM, search: true },
    actorId: { valueType: VALUE_TYPES.REFERENCE, search: true },
    actorName: { valueType: VALUE_TYPES.TEXT, keyword: true },
    actorEmail: { valueType: VALUE_TYPES.TEXT, keyword: true },
  },
  defaultSort: "-occurredAt",
  defaultPageSize: 20,
});

// One object's history is a scope reached from its row action, independent of searchable fields.
export const auditLogSearchConfig = {
  ...baseAuditLogSearchConfig,
  input: baseAuditLogSearchConfig.input.and(auditTargetScopeSchema),
  offsetInput: baseAuditLogSearchConfig.offsetInput.and(auditTargetScopeSchema),
  cursorInput: baseAuditLogSearchConfig.cursorInput.and(auditTargetScopeSchema),
};

export type ListAuditLogsInput = z.output<typeof auditLogSearchConfig.cursorInput>;
export type ListAuditLogsOutput = z.output<typeof auditLogSearchConfig.cursorOutput>;
