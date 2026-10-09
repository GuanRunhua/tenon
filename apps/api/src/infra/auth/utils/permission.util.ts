import { and, eq, isNull } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
// Every request reads live assignments; retired stored keys never grant access.
export async function loadActorPermissions(
  db: DbExecutor,
  actor: Pick<Actor, "id" | "isSuperAdmin"> | null,
): Promise<Permission[]> {
  if (!actor) {
    return [];
  }
  if (actor.isSuperAdmin) {
    return [...PERMISSIONS];
  }
  const rows = await db
    .selectDistinct({ permission: rolePermissions.permission })
    .from(userRoles)
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), isNull(roles.deletedAt)))
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .where(eq(userRoles.userId, actor.id));
  const stored = new Set(rows.map((row) => row.permission));
  return PERMISSIONS.filter((permission) => stored.has(permission));
}
