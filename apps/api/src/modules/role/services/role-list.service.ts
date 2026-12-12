import { and, isNull, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { getDemoFixtureScope } from "#/infra/db/utils/demo-fixture-scope.util.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { selectsFilterValue } from "#/infra/list-query/utils/selects-filter-value.util.ts";
import { roleSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { ListRolesInput } from "@tenon/contracts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
const ROLE_LIST = createListQuery(roleSearchConfig, roles, (table) => ({
  id: table.id,
  key: table.key,
  name: table.name,
  createdAt: table.createdAt,
  status: {
    type: VALUE_TYPES.ENUM,
    expression: sql`case when ${table.deletedAt} is not null then 'deleted' else 'active' end`,
  },
}));
// Related permissions and member counts are projected without exposing private storage fields.
export async function listRoles(db: DbExecutor, input: ListRolesInput, isDemo = false) {
  return await ROLE_LIST.paginateOffset(input, {
    scope: (table) =>
      and(
        isDemo ? getDemoFixtureScope(table.id) : undefined,
        selectsFilterValue(input.filter, "status", "deleted") ? undefined : isNull(table.deletedAt),
      ),
    count: (where) => db.$count(roles, where(roles)),
    rows: async ({ where, orderBy, limit, offset }) => {
      const rows = await db.query.roles.findMany({
        columns: {
          id: true,
          key: true,
          name: true,
          deletedAt: true,
          createdAt: true,
          version: true,
        },
        with: { permissions: { columns: { permission: true } } },
        extras: {
          memberCount: (table) =>
            sql<number>`(select count(*)::int from ${userRoles} where ${userRoles.roleId} = ${table.id}${isDemo ? sql` and ${getDemoFixtureScope(userRoles.userId)}` : sql.empty()})`,
        },
        where: { RAW: where },
        orderBy,
        limit,
        offset,
      });
      return rows.map((row) => ({
        id: row.id,
        key: row.key,
        name: row.name,
        status: row.deletedAt ? ("deleted" as const) : ("active" as const),
        permissions: PERMISSIONS.filter((permission) =>
          row.permissions.some((stored) => stored.permission === permission),
        ),
        memberCount: row.memberCount,
        createdAt: row.createdAt.toISOString(),
        version: row.version,
      }));
    },
  });
}
