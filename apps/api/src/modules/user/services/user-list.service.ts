import { and, isNull, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import {
  getUserRoleScope,
  loadUserRoles,
} from "#/modules/role/services/role-membership.service.ts";
import { userSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { FilterTree, ListUsersInput } from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";

const USER_LIST = createListQuery(userSearchConfig, users, (table) => ({
  id: table.id,
  name: table.name,
  email: table.email,
  twoFactorEnabled: table.twoFactorEnabled,
  createdAt: table.createdAt,
  lastSignInAt: { column: table.lastSignInAt, sortNulls: "lowest" },
  status: {
    type: VALUE_TYPES.ENUM,
    expression: sql`case when ${table.deletedAt} is not null then ${USER_STATUS.DELETED} when ${table.disabledAt} is not null then ${USER_STATUS.DISABLED} when ${table.isPasswordSetupRequired} then ${USER_STATUS.PASSWORD_SETUP_REQUIRED} else ${USER_STATUS.ACTIVE} end`,
  },
}));
const USER_COLUMNS = {
  id: true,
  name: true,
  email: true,
  isSuperAdmin: true,
  twoFactorEnabled: true,
  createdAt: true,
  lastSignInAt: true,
  isPasswordSetupRequired: true,
  disabledAt: true,
  deletedAt: true,
} as const;

// Positive deleted selection expands the base scope; the compiler still applies the entire expression.
function includesDeleted(tree: FilterTree | undefined): boolean {
  return (
    tree?.rules.some((rule) =>
      "rules" in rule
        ? includesDeleted(rule)
        : rule.field === "status" &&
          ((rule.operator === "=" && rule.value === USER_STATUS.DELETED) ||
            (rule.operator === "in" && rule.value.includes(USER_STATUS.DELETED))),
    ) ?? false
  );
}

// Exact cursor positions remain private; public dates keep the established millisecond rendering.
function projectUser(row: Pick<typeof users.$inferSelect, keyof typeof USER_COLUMNS>) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    status: getAccountState(row),
    isSuperAdmin: row.isSuperAdmin,
    twoFactorEnabled: row.twoFactorEnabled,
    createdAt: row.createdAt.toISOString(),
    lastSignInAt: row.lastSignInAt?.toISOString() ?? null,
  };
}

// Every count, retry, row and existence query shares the same module-owned scope and expression.
export async function listUsers(db: DbExecutor, input: ListUsersInput) {
  const isDeletedIncluded = input.roles === undefined && includesDeleted(input.filter);
  // Members always exclude deleted users, even when an explicit status condition selects them.
  function scopedWhere(table: typeof users, where: (table: typeof users) => SQL) {
    return (
      and(
        isDeletedIncluded ? undefined : isNull(table.deletedAt),
        getUserRoleScope(table, input.roles),
        where(table),
      ) ?? sql`false`
    );
  }
  if (input.pagination === "cursor") {
    return USER_LIST.paginateCursor(input, {
      rows: async ({ where, orderBy, limit, cursorValue }) => {
        const rows = await db.query.users.findMany({
          columns: USER_COLUMNS,
          extras: { cursorValue },
          where: { RAW: (table) => scopedWhere(table, where) },
          orderBy,
          limit,
        });
        const memberships = await loadUserRoles(
          db,
          rows.map((row) => row.id),
        );
        return rows.map((row) => ({
          item: { ...projectUser(row), roles: memberships.get(row.id) ?? [] },
          cursorValue: row.cursorValue,
        }));
      },
      exists: async (where) =>
        (await db.select({ id: users.id }).from(users).where(scopedWhere(users, where)).limit(1))
          .length > 0,
    });
  }
  return USER_LIST.paginateOffset(input, {
    count: (where) => db.$count(users, scopedWhere(users, where)),
    rows: async ({ where, orderBy, limit, offset }) => {
      const rows = await db.query.users.findMany({
        columns: USER_COLUMNS,
        where: { RAW: (table) => scopedWhere(table, where) },
        orderBy,
        limit,
        offset,
      });
      const memberships = await loadUserRoles(
        db,
        rows.map((row) => row.id),
      );
      return rows.map((row) => ({ ...projectUser(row), roles: memberships.get(row.id) ?? [] }));
    },
  });
}
