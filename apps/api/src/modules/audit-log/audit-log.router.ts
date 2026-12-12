import { os } from "#/infra/orpc/orpc.base.ts";

import { getAuditTarget, listAuditLogs } from "./services/audit-log-list.service.ts";

// Reading the log is not itself a management write, so it records no audit entry.
export const auditLogRouter = {
  list: os.auditLog.list.handler(({ context, input }) =>
    listAuditLogs(context.db, input, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
  getTarget: os.auditLog.getTarget.handler(({ context, input }) =>
    getAuditTarget(context.db, input.targetId, Boolean(context.config.DEMO_ACTOR_ID)),
  ),
};
