import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import {
  findLatestSuccessAudit,
  runAuditedOperation,
} from "#/modules/audit-log/services/audit-log.service.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import { roleDeletionAuditSchema } from "#/modules/role/schemas/role-deletion-audit.schema.ts";
import type {
  RoleAuditOperationMetadata,
  RoleAuditedOperationResult,
} from "#/modules/role/types/role-audit.types.ts";
import type {
  AddRoleMembersInput,
  CreateRoleInput,
  DeleteRoleOutput,
  RemoveRoleMemberInput,
  RoleTarget,
  LocalizedText,
  Locale,
  UndoDeleteRoleInput,
  UpdateRoleInput,
} from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import { localeSchema } from "@tenon/contracts/schemas";
import {
  TENON_ERRORS,
  TenonConflictException,
  TenonForbiddenException,
  TenonInternalException,
  TenonNotFoundException,
} from "@tenon/exceptions";

import { assertRoleUnique } from "./role-conflict.service.ts";
import { incrementUserVersions, lockRoleMembers } from "./role-membership.service.ts";
// A role lock makes state and old audit values authoritative for all changes to that role; an edit
// form's version is compared after the state check.
async function lockRole(
  db: DbExecutor,
  roleId: string,
  isDeletedExpected = false,
  expectedVersion?: number,
) {
  const [role] = await db
    .select({
      id: roles.id,
      key: roles.key,
      name: roles.name,
      deletedAt: roles.deletedAt,
      version: roles.version,
    })
    .from(roles)
    .where(eq(roles.id, roleId))
    .for("update");
  if (!role) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  if ((role.deletedAt !== null) !== isDeletedExpected) {
    throw new TenonConflictException(TENON_ERRORS.ROLE_STATE_CONFLICT);
  }
  if (expectedVersion !== undefined && role.version !== expectedVersion) {
    throw new TenonConflictException(TENON_ERRORS.EDIT_CONFLICT);
  }
  return role;
}
// Members lock before the role, as in every membership write. A plain lock without eligibility
// checks: a member's own state must not block the role's deletion.
async function lockCurrentMembers(db: DbExecutor, roleId: string) {
  const members = await db
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .where(eq(userRoles.roleId, roleId));
  const locked = await db
    .select({ id: users.id })
    .from(users)
    .where(
      inArray(
        users.id,
        members.map((row) => row.userId),
      ),
    )
    .orderBy(asc(users.id))
    .for("update");
  return new Set(locked.map((user) => user.id));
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
  input: { key?: string; name: LocalizedText },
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
          .values({ key: input.key, name: input.name })
          .returning({ id: roles.id, name: roles.name });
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
          "name.en": { from: null, to: role.name.en },
          ...(role.name["zh-CN"] === undefined
            ? {}
            : { "name.zh-CN": { from: null, to: role.name["zh-CN"] } }),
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
      const previous = await lockRole(tx, input.roleId, false, input.version);
      const stored = await tx
        .select({ permission: rolePermissions.permission })
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, input.roleId));
      const before = stored
        .map((row) => row.permission)
        .filter((key) => PERMISSIONS.some((permission) => permission === key))
        .sort();
      const after = [...input.permissions].sort();
      const texts: Partial<LocalizedText> = {};
      const deletedKeys: Exclude<Locale, "en">[] = [];
      for (const locale of localeSchema.options) {
        const value = input.name[locale];
        if (value === null && locale !== "en") {
          deletedKeys.push(locale);
        } else if (typeof value === "string") {
          texts[locale] = value;
        }
      }
      const candidate = { ...previous.name, ...texts };
      for (const locale of deletedKeys) {
        delete candidate[locale];
      }
      const updated = await writeUniqueRole(
        tx,
        { name: candidate },
        input.roleId,
        async (savepoint) => {
          // Scalar-bound ARRAY elements avoid Drizzle expanding a JS array into an SQL tuple.
          const deleted = sql`array[${sql.join(
            deletedKeys.map((key) => sql`${key}`),
            sql`, `,
          )}]::text[]`;
          const [role] = await savepoint
            .update(roles)
            .set({
              name: sql`(${roles.name} || ${JSON.stringify(texts)}::jsonb) - ${deleted}`,
              version: sql`${roles.version} + 1`,
            })
            .where(eq(roles.id, input.roleId))
            .returning({ name: roles.name });
          if (!role) {
            throw new TenonInternalException({ message: "Role update returned no row" });
          }
          await replaceRolePermissions(savepoint, input.roleId, input.permissions);
          return role;
        },
      );
      return {
        result: { roleId: input.roleId },
        changes: {
          ...(previous.name.en === updated.name.en
            ? {}
            : { "name.en": { from: previous.name.en, to: updated.name.en } }),
          ...(previous.name["zh-CN"] === updated.name["zh-CN"]
            ? {}
            : {
                "name.zh-CN": {
                  from: previous.name["zh-CN"] ?? null,
                  to: updated.name["zh-CN"] ?? null,
                },
              }),
          ...(JSON.stringify(before) === JSON.stringify(after)
            ? {}
            : { permissions: { from: before, to: after } }),
        },
      };
    },
  );
}
// Deleting records every removed member, moves their edit versions and returns the role version it
// wrote: Undo sends it back to prove that nothing changed since.
export async function deleteRole(db: DbExecutor, request: AuditRequest, roleId: string) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.delete",
      targetType: "role",
      targetId: roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<DeleteRoleOutput>> => {
      const lockedIds = await lockCurrentMembers(tx, roleId);
      const role = await lockRole(tx, roleId);
      const removed = await tx
        .delete(userRoles)
        .where(eq(userRoles.roleId, roleId))
        .returning({ userId: userRoles.userId });
      // A member added before the role lock was not locked, and locking it now would take a user
      // after the role; repeating the deletion reads the new member.
      if (removed.some((row) => !lockedIds.has(row.userId))) {
        throw new TenonConflictException(TENON_ERRORS.EDIT_CONFLICT);
      }
      await incrementUserVersions(
        tx,
        removed.map((row) => row.userId),
      );
      await tx
        .update(roles)
        .set({ deletedAt: sql`now()`, version: sql`${roles.version} + 1` })
        .where(eq(roles.id, roleId));
      return {
        result: { roleId, version: role.version + 1 },
        changes: { deleted: { from: false, to: true } },
        details: { removedUserIds: removed.map((row) => row.userId).sort() },
      };
    },
  );
}
// Restoration preserves metadata but never restores grants. It needs no uniqueness check: the
// unique indexes keep covering a deleted role's key and names, so no other role can have taken them.
export async function restoreRole(db: DbExecutor, request: AuditRequest, roleId: string) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.restore",
      targetType: "role",
      targetId: roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      await lockRole(tx, roleId, true);
      await tx
        .update(roles)
        .set({ deletedAt: null, version: sql`${roles.version} + 1` })
        .where(eq(roles.id, roleId));
      return { result: { roleId }, changes: { deleted: { from: true, to: false } } };
    },
  );
}
// Undo reverses the actor's own latest deletion of a role untouched since: the role returns with
// the members that deletion's audit recorded, or not at all. Users lock before the role, as in
// every membership write.
export async function undoRoleDeletion(
  db: DbExecutor,
  request: AuditRequest,
  input: UndoDeleteRoleInput,
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "role.undoDelete",
      targetType: "role",
      targetId: input.roleId,
    } satisfies RoleAuditOperationMetadata,
    async (tx): Promise<RoleAuditedOperationResult<RoleTarget>> => {
      // Read before any lock: a later restore or deletion would move the version checked below.
      const deletion = await findLatestSuccessAudit(tx, "role.delete", input.roleId);
      const userIds = deletion
        ? roleDeletionAuditSchema.parse(deletion.details).removedUserIds
        : [];
      await lockRoleMembers(tx, userIds, request.actorId);
      await lockRole(tx, input.roleId, true, input.version);
      // An actor reverses only memberships they removed.
      if (deletion?.actorId !== request.actorId) {
        throw new TenonForbiddenException(TENON_ERRORS.FORBIDDEN);
      }
      if (userIds.length > 0) {
        await tx
          .insert(userRoles)
          .values(userIds.map((userId) => ({ userId, roleId: input.roleId })));
      }
      await incrementUserVersions(tx, userIds);
      await tx
        .update(roles)
        .set({ deletedAt: null, version: sql`${roles.version} + 1` })
        .where(eq(roles.id, input.roleId));
      return {
        result: { roleId: input.roleId },
        changes: { deleted: { from: true, to: false } },
        details: { addedUserIds: userIds, undoneAuditId: deletion.id },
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
      await lockRoleMembers(tx, input.userIds, request.actorId);
      await lockRole(tx, input.roleId);
      const added = await tx
        .insert(userRoles)
        .values(input.userIds.map((userId) => ({ userId, roleId: input.roleId })))
        .onConflictDoNothing()
        .returning({ userId: userRoles.userId });
      await incrementUserVersions(
        tx,
        added.map((row) => row.userId),
      );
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
      await lockRoleMembers(tx, [input.userId], request.actorId);
      await lockRole(tx, input.roleId);
      const removed = await tx
        .delete(userRoles)
        .where(and(eq(userRoles.roleId, input.roleId), eq(userRoles.userId, input.userId)))
        .returning({ userId: userRoles.userId });
      await incrementUserVersions(
        tx,
        removed.map((row) => row.userId),
      );
      return {
        result: { roleId: input.roleId },
        changes: {},
        details: { removedUserIds: removed.map((row) => row.userId) },
      };
    },
  );
}
