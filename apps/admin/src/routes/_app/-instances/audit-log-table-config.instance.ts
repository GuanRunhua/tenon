import { getAuditLogListQueryOptions } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { defineTableConfig } from "#/routes/_app/-factories/table-config.factory.ts";
import { auditLogSearchConfig } from "@tenon/contracts";

// The log grows without bound, so it pages by cursor only.
export const auditLogTableConfig = defineTableConfig(auditLogSearchConfig, {
  pagination: "cursor",
  queryOptions: getAuditLogListQueryOptions,
});
