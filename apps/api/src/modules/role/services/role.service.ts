import { and, eq, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import { runAuditedOperation } from "#/modules/audit-log/services/audit-log.service.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import type {
  RoleAuditOperationMetadata,
  RoleAuditedOperationResult,
} from "#/modules/role/types/role-audit.types.ts";
import type {
  AddRoleMembersInput,
  CreateRoleInput,
  RemoveRoleMemberInput,
  RoleTarget,
  UpdateRoleInput,
} from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import {
  TENON_ERRORS,
  TenonConflictException,
  TenonInternalException,
  TenonNotFoundException,
} from "@tenon/exceptions";

import { assertRoleUnique } from "./role-conflict.service.ts";
import { lockRoleMembers } from "./role-membership.service.ts";
// A role lock makes state and old audit values authoritative for all changes to that role.
async function lockRole(db: DbExecutor, roleId: string, isDeleted = false) {
  const [role] = await db
    .select({
      id: roles.id,
      key: roles.key,
      nameEn: roles.nameEn,
      nameZh: roles.nameZh,
      deletedAt: roles.deletedAt,
    })
    .from(roles)
    .where(eq(roles.id, roleId))
    .for("update");
  if (!role) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  if ((role.deletedAt !== null) !== isDeleted) {
    throw new TenonConflictException(TENON_ERRORS.ROLE_STATE_CONFLICT);
  }
  return role;
}
// Permission replacement stays inside the role mutation's transaction; callers supply validated keys.
async function replaceRolePermissions(
  db: DbExecutor,
  roleId: string,
  permissions: readonly string[],
) {
  await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  if (permissions.length > 0) {
    await db
      .insert(rolePermissions)
      .values(permissions.map((permission) => ({ roleId, permission })));
  }
}
// A savepoint restores a usable transaction before querying the winner of a uniqueness race.
async function writeUniqueRole<Result>(
  db: DbExecutor,
  input: { key?: string; nameEn: string; nameZh?: string | null },
  excludingRoleId: string | undefined,
  write: (tx: DbExecutor) => Promise<Result>,
): Promise<Result> {
  await assertRoleUnique(db, input, excludingRoleId);
  try {
    return await db.transaction(write);
  } catch (error) {
    await assertRoleUnique(db, input, excludingRoleId, { cause: error });
    throw error;
  }
}
// Creation and its safe before/after snapshot either commit together or leave no role.
export async function createRole(db: DbExecutor, request: AuditRequest, input: CreateRoleInput) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.create",
      targetType: "role",
      failureDetails: { key: input.key },
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      const role = await writeUniqueRole(tx, input, undefined, async (savepoint) => {
        const [created] = await savepoint
          .insert(roles)
          .values({ key: input.key, nameEn: input.nameEn, nameZh: input.nameZh ?? null })
          .returning({ id: roles.id });
        if (!created) {
          throw new TenonInternalException({ message: "Role insert returned no row" });
        }
        await replaceRolePermissions(savepoint, created.id, input.permissions);
        return created;
      });
      return {
        result: { roleId: role.id },
        targetId: role.id,
        changes: {
          key: { from: null, to: input.key },
          nameEn: { from: null, to: input.nameEn },
          ...(input.nameZh === undefined ? {} : { nameZh: { from: null, to: input.nameZh } }),
          permissions: { from: null, to: [...input.permissions].sort() },
        },
      };
    },
  );
}
// Editing cannot change the key or members, and unchanged values do not create artificial diffs.
export async function updateRole(db: DbExecutor, request: AuditRequest, input: UpdateRoleInput) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.update",
      targetType: "role",
      targetId: input.roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      const previous = await lockRole(tx, input.roleId);
      const stored = await tx
        .select({ permission: rolePermissions.permission })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, input.roleId));
      const before = stored
        .map((row) => row.permission)
        .filter((key) => PERMISSIONS.some((permission) => permission === key))
        .sort();
      const after = [...input.permissions].sort();
      await writeUniqueRole(tx, input, input.roleId, async (savepoint) => {
        await savepoint
          .update(roles)
          .set({ nameEn: input.nameEn, nameZh: input.nameZh, updatedAt: sql`now()` })
          .where(eq(roles.id, input.roleId));
        await replaceRolePermissions(savepoint, input.roleId, input.permissions);
      });
      return {
        result: { roleId: input.roleId },
        changes: {
          ...(previous.nameEn === input.nameEn
            ? {}
            : { nameEn: { from: previous.nameEn, to: input.nameEn } }),
          ...(previous.nameZh === input.nameZh
            ? {}
            : { nameZh: { from: previous.nameZh, to: input.nameZh } }),
          ...(JSON.stringify(before) === JSON.stringify(after)
            ? {}
            : { permissions: { from: before, to: after } }),
        },
      };
    },
  );
}
// Deleting records every removed member; restoration preserves metadata but never restores grants.
export async function changeRoleState(
  db: DbExecutor,
  request: AuditRequest,
  roleId: string,
  operation: "delete" | "restore",
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: `role.${operation}`,
      targetType: "role",
      targetId: roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      const role = await lockRole(tx, roleId, operation === "restore");
      if (operation === "restore") {
        await assertRoleUnique(
          tx,
          { key: role.key, nameEn: role.nameEn, nameZh: role.nameZh },
          roleId,
        );
      }
      const removed =
        operation === "delete"
          ? await tx
              .delete(userRoles)
              .where(eq(userRoles.roleId, roleId))
              .returning({ userId: userRoles.userId })
          : [];
      await tx
        .update(roles)
        .set({ deletedAt: operation === "delete" ? sql`now()` : null, updatedAt: sql`now()` })
        .where(eq(roles.id, roleId));
      return {
        result: { roleId },
        changes: { deleted: { from: operation === "restore", to: operation === "delete" } },
        ...(operation === "delete"
          ? { details: { removedUserIds: removed.map((row) => row.userId).sort() } }
          : {}),
      };
    },
  );
}
// Eligible users lock first, then the role; idempotent additions record only newly inserted rows.
export async function addRoleMembers(
  db: DbExecutor,
  request: AuditRequest,
  input: AddRoleMembersInput,
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.addMembers",
      targetType: "role",
      targetId: input.roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      await lockRoleMembers(tx, input.userIds);
      await lockRole(tx, input.roleId);
      const added = await tx
        .insert(userRoles)
        .values(input.userIds.map((userId) => ({ userId, roleId: input.roleId })))
        .onConflictDoNothing()
        .returning({ userId: userRoles.userId });
      return {
        result: { roleId: input.roleId },
        changes: {},
        details: { addedUserIds: added.map((row) => row.userId).sort() },
      };
    },
  );
}
// Removing an eligible non-member succeeds with an empty change, while invalid targets remain errors.
export async function removeRoleMember(
  db: DbExecutor,
  request: AuditRequest,
  input: RemoveRoleMemberInput,
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.removeMember",
      targetType: "role",
      targetId: input.roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      await lockRoleMembers(tx, [input.userId]);
      await lockRole(tx, input.roleId);
      const removed = await tx
        .delete(userRoles)
        .where(and(eq(userRoles.roleId, input.roleId), eq(userRoles.userId, input.userId)))
        .returning({ userId: userRoles.userId });
      return {
        result: { roleId: input.roleId },
        changes: {},
        details: { removedUserIds: removed.map((row) => row.userId) },
      };
    },
  );
}
