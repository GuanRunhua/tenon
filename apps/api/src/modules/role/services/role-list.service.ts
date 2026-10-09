import { and, isNull, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { roleSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree, ListRolesInput } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
const ROLE_LIST = createListQuery(roleSearchConfig, roles, (table) => ({
  id: table.id,
  key: table.key,
  nameEn: table.nameEn,
  nameZh: table.nameZh,
  createdAt: table.createdAt,
  status: {
    type: VALUE_TYPES.ENUM,
    expression: sql`case when ${table.deletedAt} is not null then 'deleted' else 'active' end`,
  },
}));
// Positive deleted selection expands the scope before the full validated expression is applied.
function includesDeleted(tree: FilterTree | undefined): boolean {
  return (
    tree?.rules.some((rule) =>
      "rules" in rule
        ? includesDeleted(rule)
        : rule.field === "status" &&
          ((rule.operator === "=" && rule.value === "deleted") ||
            (rule.operator === "in" && rule.value.includes("deleted"))),
    ) ?? false
  );
}
// Count, corrected pages and rows all use the same explicit deleted opt-in.
function getRoleScope(table: typeof roles, input: ListRolesInput) {
  return includesDeleted(input.filter) ? undefined : isNull(table.deletedAt);
}
// Related permissions and member counts are projected without exposing private storage fields.
export async function listRoles(db: DbExecutor, input: ListRolesInput) {
  return await ROLE_LIST.paginateOffset(input, {
    count: (where) => db.$count(roles, and(getRoleScope(roles, input), where(roles))),
    rows: async ({ where, orderBy, limit, offset }) => {
      const rows = await db.query.roles.findMany({
        columns: {
          id: true,
          key: true,
          nameEn: true,
          nameZh: true,
          deletedAt: true,
          createdAt: true,
        },
        with: { permissions: { columns: { permission: true } } },
        extras: {
          memberCount: (table) =>
            sql<number>`(select count(*)::int from ${userRoles} where ${userRoles.roleId} = ${table.id})`,
        },
        where: { RAW: (table) => and(getRoleScope(table, input), where(table)) ?? sql`false` },
        orderBy,
        limit,
        offset,
      });
      return rows.map((row) => ({
        id: row.id,
        key: row.key,
        nameEn: row.nameEn,
        nameZh: row.nameZh,
        status: row.deletedAt ? ("deleted" as const) : ("active" as const),
        permissions: PERMISSIONS.filter((permission) =>
          row.permissions.some((stored) => stored.permission === permission),
        ),
        memberCount: row.memberCount,
        createdAt: row.createdAt.toISOString(),
      }));
    },
  });
}
