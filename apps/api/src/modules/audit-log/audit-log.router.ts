import { os } from "#/infra/orpc/orpc.base.ts";

import { listAuditLogs } from "./services/audit-log-list.service.ts";

// Reading the log is not itself a management write, so it records no audit entry.
export const auditLogRouter = {
  list: os.auditLog.list.handler(({ context, input }) => listAuditLogs(context.db, input)),
};
