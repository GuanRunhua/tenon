import { and, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { getDemoFixtureScope, isDemoFixtureId } from "#/infra/db/utils/demo-fixture-scope.util.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { loadRoleSummaries } from "#/modules/role/services/role-summary.service.ts";
import { loadUserSummaries } from "#/modules/user/services/user-summary.service.ts";
import {
  auditActionSchema,
  auditDetailsSchema,
  auditLogSearchConfig,
  auditTargetTypeSchema,
} from "@tenon/contracts";
import type { AuditAction, AuditDetails, ListAuditLogsInput } from "@tenon/contracts";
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
function readStoredAuditLog({ actor, ...row }: AuditLogRow) {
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
type StoredAuditLog = ReturnType<typeof readStoredAuditLog>;

// Member extras name users by ID, in recorded order without repeats.
function getMemberIds(details: AuditDetails) {
  return [...new Set([...(details.addedUserIds ?? []), ...(details.removedUserIds ?? [])])];
}
// A user's `roles` change records role keys; every other change value stays opaque JSON.
function getRoleKeys(log: StoredAuditLog) {
  const change = log.targetType === "user" ? log.details.changes?.roles : undefined;
  const keys = [change?.from, change?.to].flatMap((value) =>
    Array.isArray(value) ? value.filter((key) => typeof key === "string") : [],
  );
  return [...new Set(keys)];
}
// A target that no longer resolves is shown as absent rather than failing the whole page.
function resolveTarget(
  log: Pick<StoredAuditLog, "targetType" | "targetId">,
  userSummaries: UserSummaries,
  roleSummaries: RoleSummaries,
) {
  if (log.targetId === null) {
    return null;
  }
  if (log.targetType === "user") {
    const user = userSummaries.get(log.targetId);
    return user
      ? { type: "user" as const, name: user.name, email: user.email, isDeleted: user.isDeleted }
      : null;
  }
  const role = roleSummaries.byId.get(log.targetId);
  return role
    ? { type: "role" as const, key: role.key, name: role.name, isDeleted: role.isDeleted }
    : null;
}

// Public items expose current names beside the immutable record; private storage stays hidden.
function projectAuditLog(
  log: StoredAuditLog,
  userSummaries: UserSummaries,
  roleSummaries: RoleSummaries,
) {
  return {
    id: log.id,
    occurredAt: log.occurredAt.toISOString(),
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    target: resolveTarget(log, userSummaries, roleSummaries),
    outcome: log.outcome,
    errorCode: log.errorCode,
    actorId: log.actorId,
    actorName: log.actor?.name ?? null,
    actorEmail: log.actor?.email ?? null,
    isActorDeleted: log.actor !== null && log.actor.deletedAt !== null,
    requestId: log.requestId,
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    details: log.details,
    references: {
      users: getMemberIds(log.details).flatMap((id) => userSummaries.get(id) ?? []),
      roles: getRoleKeys(log).flatMap((key) => {
        const role = roleSummaries.byKey.get(key);
        return role ? [{ key: role.key, name: role.name, isDeleted: role.isDeleted }] : [];
      }),
    },
  };
}

// Membership changes are stored on one side only: role records name members by ID, user records
// name assigned roles by key. A target's history also reads the other side's records.
const ROLE_MEMBERSHIP_ACTIONS = [
  "role.addMembers",
  "role.removeMember",
  "role.delete",
  "role.undoDelete",
] satisfies AuditAction[];
const USER_ROLE_ACTIONS = [
  "user.setRoles",
  "user.delete",
  "user.undoDelete",
] satisfies AuditAction[];

function containsJson(details: typeof auditLogs.details, value: object) {
  return sql`${details} @> ${JSON.stringify(value)}::jsonb`;
}
// User and role IDs never collide, so a role key exists only for a role.
function getTargetHistoryScope(
  table: typeof auditLogs,
  targetId: string,
  roleKey: string | undefined,
) {
  return or(
    eq(table.targetId, targetId),
    and(
      eq(table.targetType, "role"),
      inArray(table.action, ROLE_MEMBERSHIP_ACTIONS),
      or(
        containsJson(table.details, { addedUserIds: [targetId] }),
        containsJson(table.details, { removedUserIds: [targetId] }),
      ),
    ),
    roleKey === undefined ? undefined : getRoleAssignmentScope(table, roleKey),
  );
}
// Role keys never change, so the current key matches every older log. An assignment that kept
// the role names it on both sides and changed nothing for it.
function getRoleAssignmentScope(table: typeof auditLogs, roleKey: string) {
  const from = containsJson(table.details, { changes: { roles: { from: [roleKey] } } });
  const to = containsJson(table.details, { changes: { roles: { to: [roleKey] } } });
  return and(
    eq(table.targetType, "user"),
    inArray(table.action, USER_ROLE_ACTIONS),
    or(from, to),
    sql`(${from}) <> (${to})`,
  );
}

// Rows and cursor existence share the target scope; names resolve in one batch per kind.
export async function listAuditLogs(db: DbExecutor, input: ListAuditLogsInput, isDemo = false) {
  // Stored member IDs are lowercase JSON text, which compares case-sensitively unlike a UUID column.
  const targetId = input.targetId?.toLowerCase();
  const roleKey =
    targetId === undefined
      ? undefined
      : (await loadRoleSummaries(db, { ids: [targetId], keys: [] })).byId.get(targetId)?.key;
  return await AUDIT_LOG_LIST.paginateCursor(input, {
    scope: (table) =>
      and(
        isDemo ? getDemoFixtureScope(table.id) : undefined,
        targetId === undefined ? undefined : getTargetHistoryScope(table, targetId, roleKey),
      ),
    rows: async ({ where, orderBy, limit, cursorValue }) => {
      const rows = await db.query.auditLogs.findMany({
        columns: AUDIT_LOG_COLUMNS,
        with: { actor: { columns: { name: true, email: true, deletedAt: true } } },
        extras: { cursorValue },
        where: { RAW: where },
        orderBy,
        limit,
      });
      const logs = rows.map(({ cursorValue: position, ...row }) => ({
        log: readStoredAuditLog(row),
        position,
      }));
      const [userSummaries, roleSummaries] = await Promise.all([
        loadUserSummaries(
          db,
          logs.flatMap(({ log }) => [
            ...(log.targetType === "user" && log.targetId !== null ? [log.targetId] : []),
            ...getMemberIds(log.details),
          ]),
        ),
        loadRoleSummaries(db, {
          ids: logs.flatMap(({ log }) =>
            log.targetType === "role" && log.targetId !== null ? [log.targetId] : [],
          ),
          keys: logs.flatMap(({ log }) => getRoleKeys(log)),
        }),
      ]);
      return logs.map(({ log, position }) => ({
        item: projectAuditLog(log, userSummaries, roleSummaries),
        cursorValue: position,
      }));
    },
    exists: async (where) =>
      (await db.select({ id: auditLogs.id }).from(auditLogs).where(where(auditLogs)).limit(1))
        .length > 0,
  });
}

// The scope's own name, read by ID rather than from listed records, so a filter that leaves only
// records stored on the other side of a membership still names it.
export async function getAuditTarget(db: DbExecutor, targetId: string, isDemo = false) {
  if (isDemo && !isDemoFixtureId(targetId)) {
    return null;
  }
  const id = targetId.toLowerCase();
  const [userSummaries, roleSummaries] = await Promise.all([
    loadUserSummaries(db, [id]),
    loadRoleSummaries(db, { ids: [id], keys: [] }),
  ]);
  return (
    resolveTarget({ targetType: "user", targetId: id }, userSummaries, roleSummaries) ??
    resolveTarget({ targetType: "role", targetId: id }, userSummaries, roleSummaries)
  );
}
