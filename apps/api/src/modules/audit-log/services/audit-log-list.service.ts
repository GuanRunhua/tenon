import { and, eq, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { loadRoleSummaries } from "#/modules/role/services/role-summary.service.ts";
import { loadUserSummaries } from "#/modules/user/services/user-summary.service.ts";
import {
  auditActionSchema,
  auditDetailsSchema,
  auditLogSearchConfig,
  auditTargetTypeSchema,
} from "@tenon/contracts";
import type { AuditDetails, ListAuditLogsInput } from "@tenon/contracts";
import { TenonInternalException } from "@tenon/exceptions";

const AUDIT_LOG_LIST = createListQuery(auditLogSearchConfig, auditLogs, (table) => ({
  id: table.id,
  occurredAt: table.occurredAt,
  action: table.action,
  targetType: table.targetType,
  outcome: table.outcome,
  actorId: table.actorId,
  actorName: { related: users, on: eq(users.id, table.actorId), column: users.name },
  actorEmail: { related: users, on: eq(users.id, table.actorId), column: users.email },
}));
const AUDIT_LOG_COLUMNS = {
  id: true,
  occurredAt: true,
  actorId: true,
  action: true,
  targetType: true,
  targetId: true,
  outcome: true,
  errorCode: true,
  requestId: true,
  ipAddress: true,
  userAgent: true,
  details: true,
} as const;
// Stored records are immutable: unknown extras are dropped on read while known ones stay typed.
const storedAuditDetailsSchema = z.object(auditDetailsSchema.shape);

type AuditLogRow = Pick<typeof auditLogs.$inferSelect, keyof typeof AUDIT_LOG_COLUMNS> & {
  actor: Pick<typeof users.$inferSelect, "name" | "email" | "deletedAt"> | null;
};
type UserSummaries = Awaited<ReturnType<typeof loadUserSummaries>>;
type RoleSummaries = Awaited<ReturnType<typeof loadRoleSummaries>>;

// Validate the stored record once, so collection and projection read typed values.
function readStoredRecord({ actor, ...row }: AuditLogRow) {
  if (row.actorId !== null && !actor) {
    throw new TenonInternalException({ message: "Audit actor row is missing" });
  }
  return {
    ...row,
    action: auditActionSchema.parse(row.action),
    targetType: auditTargetTypeSchema.parse(row.targetType),
    details: storedAuditDetailsSchema.parse(row.details),
    actor,
  };
}
type StoredRecord = ReturnType<typeof readStoredRecord>;

// Member extras name users by ID, in recorded order without repeats.
function getMemberIds(details: AuditDetails) {
  return [...new Set([...(details.addedUserIds ?? []), ...(details.removedUserIds ?? [])])];
}
// A user's `roles` change records role keys; every other change value stays opaque JSON.
function getRoleKeys(record: StoredRecord) {
  const change = record.targetType === "user" ? record.details.changes?.roles : undefined;
  const keys = [change?.from, change?.to].flatMap((value) =>
    Array.isArray(value) ? value.filter((key) => typeof key === "string") : [],
  );
  return [...new Set(keys)];
}
// A target that no longer resolves is shown as absent rather than failing the whole page.
function resolveTarget(
  record: StoredRecord,
  userSummaries: UserSummaries,
  roleSummaries: RoleSummaries,
) {
  if (record.targetId === null) {
    return null;
  }
  if (record.targetType === "user") {
    const user = userSummaries.get(record.targetId);
    return user
      ? { type: "user" as const, name: user.name, email: user.email, deleted: user.deleted }
      : null;
  }
  const role = roleSummaries.byId.get(record.targetId);
  return role
    ? { type: "role" as const, key: role.key, name: role.name, deleted: role.deleted }
    : null;
}

// Public items expose current names beside the immutable record; private storage stays hidden.
function projectAuditLog(
  record: StoredRecord,
  userSummaries: UserSummaries,
  roleSummaries: RoleSummaries,
) {
  return {
    id: record.id,
    occurredAt: record.occurredAt.toISOString(),
    action: record.action,
    targetType: record.targetType,
    targetId: record.targetId,
    target: resolveTarget(record, userSummaries, roleSummaries),
    outcome: record.outcome,
    errorCode: record.errorCode,
    actorId: record.actorId,
    actorName: record.actor?.name ?? null,
    actorEmail: record.actor?.email ?? null,
    actorDeleted: record.actor !== null && record.actor.deletedAt !== null,
    requestId: record.requestId,
    ipAddress: record.ipAddress,
    userAgent: record.userAgent,
    details: record.details,
    references: {
      users: getMemberIds(record.details).flatMap((id) => userSummaries.get(id) ?? []),
      roles: getRoleKeys(record).flatMap((key) => {
        const role = roleSummaries.byKey.get(key);
        return role ? [{ key: role.key, name: role.name, deleted: role.deleted }] : [];
      }),
    },
  };
}

// Rows and cursor existence share the target scope; names resolve in one batch per kind.
export async function listAuditLogs(db: DbExecutor, input: ListAuditLogsInput) {
  function scopedWhere(table: typeof auditLogs, where: (table: typeof auditLogs) => SQL) {
    return (
      and(
        input.targetId === undefined ? undefined : eq(table.targetId, input.targetId),
        where(table),
      ) ?? sql`false`
    );
  }
  return await AUDIT_LOG_LIST.paginateCursor(input, {
    rows: async ({ where, orderBy, limit, cursorValue }) => {
      const rows = await db.query.auditLogs.findMany({
        columns: AUDIT_LOG_COLUMNS,
        with: { actor: { columns: { name: true, email: true, deletedAt: true } } },
        extras: { cursorValue },
        where: { RAW: (table) => scopedWhere(table, where) },
        orderBy,
        limit,
      });
      const records = rows.map(({ cursorValue: position, ...row }) => ({
        record: readStoredRecord(row),
        position,
      }));
      const [userSummaries, roleSummaries] = await Promise.all([
        loadUserSummaries(
          db,
          records.flatMap(({ record }) => [
            ...(record.targetType === "user" && record.targetId !== null ? [record.targetId] : []),
            ...getMemberIds(record.details),
          ]),
        ),
        loadRoleSummaries(db, {
          ids: records.flatMap(({ record }) =>
            record.targetType === "role" && record.targetId !== null ? [record.targetId] : [],
          ),
          keys: records.flatMap(({ record }) => getRoleKeys(record)),
        }),
      ]);
      return records.map(({ record, position }) => ({
        item: projectAuditLog(record, userSummaries, roleSummaries),
        cursorValue: position,
      }));
    },
    exists: async (where) =>
      (
        await db
          .select({ id: auditLogs.id })
          .from(auditLogs)
          .where(scopedWhere(auditLogs, where))
          .limit(1)
      ).length > 0,
  });
}
