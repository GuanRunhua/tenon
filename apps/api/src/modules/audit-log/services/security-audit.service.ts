import type {
  SecurityAuditEvent,
  SecurityAuditRequest,
} from "#/infra/auth/types/security-audit.types.ts";
import { recordLastSignIn } from "#/infra/auth/utils/last-sign-in.util.ts";
import { findAuthUserIdByEmail } from "#/infra/auth/utils/user-identity.util.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";

// Attempted email is used only to find an existing account and never enters stored history.
export async function recordSecurityAudit(
  db: DbExecutor,
  request: SecurityAuditRequest,
  event: SecurityAuditEvent,
) {
  let userId: string;
  if (event.action === "user.signIn" && event.outcome === "failure" && "email" in event) {
    const existingId = await findAuthUserIdByEmail(db, event.email);
    if (!existingId) {
      return;
    }
    userId = existingId;
  } else {
    userId = event.userId;
  }
  const record = {
    ...request,
    action: event.action,
    targetType: "user",
    targetId: userId,
    actorId: event.action === "user.signIn" && event.outcome === "failure" ? null : userId,
    outcome: event.outcome,
    errorCode: event.outcome === "failure" ? event.errorCode : null,
    details: event.outcome === "success" ? (event.details ?? {}) : {},
  };
  if (event.action === "user.signIn" && event.outcome === "success") {
    await db.transaction(async (tx) => {
      await tx.insert(auditLogs).values(record);
      await recordLastSignIn(tx, userId);
    });
  } else {
    await db.insert(auditLogs).values(record);
  }
}
