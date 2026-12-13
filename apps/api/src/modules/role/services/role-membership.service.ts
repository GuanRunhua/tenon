import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { getDemoFixtureScope } from "#/infra/db/utils/demo-fixture-scope.util.ts";
import { relatedExists } from "#/infra/list-query/utils/related-exists.util.ts";
import { getUserOperationRejection } from "@tenon/contracts";
import type { RoleSummary } from "@tenon/contracts";
import {
  TENON_ERRORS,
  TenonConflictException,
  TenonForbiddenException,
  TenonNotFoundException,
} from "@tenon/exceptions";

// A membership must not reveal a role through either the returned labels or a role filter.
function getVisibleRoleScope(isDemo: boolean) {
  return and(isNull(roles.deletedAt), isDemo ? getDemoFixtureScope(roles.id) : undefined);
}

// Keys are the canonical lowercase IDs PostgreSQL returns; keep the public role-key order.
export async function loadUserRoles(
  db: DbExecutor,
  userIds: readonly string[],
  isDemo = false,
): Promise<Map<string, RoleSummary[]>> {
  const result = new Map<string, RoleSummary[]>();
  if (userIds.length === 0) {
    return result;
  }
  const rows = await db
    .select({
      userId: userRoles.userId,
      id: roles.id,
      key: roles.key,
      name: roles.name,
    })
    .from(userRoles)
    .innerJoin(roles, and(eq(userRoles.roleId, roles.id), getVisibleRoleScope(isDemo)))
    .where(inArray(userRoles.userId, userIds))
    .orderBy(asc(roles.key));
  for (const { userId, ...role } of rows) {
    const assigned = result.get(userId) ?? [];
    assigned.push(role);
    result.set(userId, assigned);
  }
  return result;
}
// This predicate is added by user.list to both count and every row query, including page retries.
export function getUserRoleScope(table: typeof users, roleId: string | undefined, isDemo: boolean) {
  return roleId === undefined
    ? undefined
    : relatedExists(
        userRoles,
        eq(userRoles.userId, table.id),
        and(
          eq(userRoles.roleId, roleId),
          relatedExists(roles, eq(roles.id, userRoles.roleId), getVisibleRoleScope(isDemo)),
        ),
      );
}
// Users lock before roles in SQL ID order, so concurrent deletion cannot leave a new assignment.
export async function lockRoleMembers(db: DbExecutor, userIds: readonly string[], actorId: string) {
  const targets = await db
    .select({
      id: users.id,
      isSuperAdmin: users.isSuperAdmin,
      lastSignInAt: users.lastSignInAt,
      deletedAt: users.deletedAt,
      disabledAt: users.disabledAt,
      isPasswordSetupRequired: users.isPasswordSetupRequired,
    })
    .from(users)
    .where(inArray(users.id, userIds))
    .orderBy(asc(users.id))
    .for("update");
  if (targets.length !== userIds.length) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  for (const target of targets) {
    const rejection = getUserOperationRejection(
      {
        ...target,
        status: getAccountState(target),
        lastSignInAt: target.lastSignInAt?.toISOString() ?? null,
      },
      actorId,
      "setRoles",
    );
    if (rejection?.kind === "forbidden") {
      throw new TenonForbiddenException(rejection);
    }
    if (rejection) {
      throw new TenonConflictException(rejection);
    }
  }
}
// Membership changes move each affected user's edit version; the caller holds their user locks.
export async function incrementUserVersions(db: DbExecutor, userIds: readonly string[]) {
  await db
    .update(users)
    .set({ version: sql`${users.version} + 1` })
    .where(inArray(users.id, userIds));
}
// The caller owns the user lock; role locks protect inserts and canonical UUID lookups preserve audit history.
export async function replaceUserRoles(db: DbExecutor, userId: string, roleIds: readonly string[]) {
  const selected =
    roleIds.length === 0
      ? []
      : await db
          .select({ id: roles.id, key: roles.key, deletedAt: roles.deletedAt })
          .from(roles)
          .where(inArray(roles.id, roleIds))
          .orderBy(asc(roles.id))
          .for("share");
  if (selected.length !== roleIds.length) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  if (selected.some((role) => role.deletedAt)) {
    throw new TenonConflictException(TENON_ERRORS.ROLE_STATE_CONFLICT);
  }
  const removed = await removeUserRoles(db, userId);
  if (roleIds.length > 0) {
    await db.insert(userRoles).values(roleIds.map((roleId) => ({ userId, roleId })));
  }
  return {
    from: removed.from,
    to: selected.map((role) => role.key).sort(),
  };
}
// Undo names the roles a user deletion removed by their keys, which stay reserved after deletion.
export async function loadRoleIdsByKeys(db: DbExecutor, keys: readonly string[]) {
  const selected = await db.select({ id: roles.id }).from(roles).where(inArray(roles.key, keys));
  // A role that no longer exists rejects the whole undo rather than restoring the rest.
  if (selected.length !== keys.length) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  return selected.map((role) => role.id);
}
// Canonical UUID reads and DELETE RETURNING audit only memberships this transaction actually removes.
export async function removeUserRoles(db: DbExecutor, userId: string) {
  const previous = (await loadUserRoles(db, [userId])).get(userId.toLowerCase()) ?? [];
  const removed = await db
    .delete(userRoles)
    .where(eq(userRoles.userId, userId))
    .returning({ roleId: userRoles.roleId });
  const removedIds = new Set(removed.map((role) => role.roleId));
  return {
    from: previous
      .filter((role) => removedIds.has(role.id))
      .map((role) => role.key)
      .sort(),
    to: [],
  };
}
