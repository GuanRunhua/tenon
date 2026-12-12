import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { SECURITY_ACTIVITY_ACTIONS, auditLogSearchConfig } from "@tenon/contracts";
import type { ListSecurityActivityInput, ListSecurityActivityOutput } from "@tenon/contracts";

import { listAuditLogs } from "./audit-log-list.service.ts";

// Reuse exact database cursor positions and scope both page rows and cursor existence.
export async function listUserSecurityActivity(
  db: DbExecutor,
  userId: string,
  input: ListSecurityActivityInput,
  isDemo = false,
): Promise<ListSecurityActivityOutput> {
  const page = await listAuditLogs(
    db,
    auditLogSearchConfig.cursorInput.parse({
      pagination: "cursor",
      pageSize: 20,
      sort: "-occurredAt",
      targetId: userId,
      after: input.after,
      filter: {
        combinator: "and",
        rules: [
          { field: "targetType", operator: "=", value: "user" },
          { field: "action", operator: "in", value: [...SECURITY_ACTIVITY_ACTIONS] },
        ],
      },
    }),
    isDemo,
  );
  return {
    pagination: page.pagination,
    items: page.items.map((item) => ({
      id: item.id,
      occurredAt: item.occurredAt,
      action: item.action,
      outcome: item.outcome,
      errorCode: item.errorCode,
      ipAddress: item.ipAddress,
      userAgent: item.userAgent,
      administratorName: item.actorId !== null && item.actorId !== userId ? item.actorName : null,
      revokedSessionCount: item.details.revokedSessionCount ?? null,
      affectedUserAgent: item.details.affectedUserAgent ?? null,
      passkeyName: item.details.passkeyName ?? null,
    })),
  };
}
