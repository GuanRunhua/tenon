import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { userListDefinition } from "@tenon/contracts";
import type { ListUsersInput, UserStatus } from "@tenon/contracts";

const USER_LIST = createListQuery(userListDefinition, users, (table) => ({
  id: table.id,
  name: table.name,
  email: table.email,
  createdAt: table.createdAt,
}));

// The same scope runs for count, initial rows and corrected pages, preserving account-state precedence.
function getUserScope(table: typeof users, status: UserStatus | undefined) {
  if (status === "deleted") {
    return isNotNull(table.deletedAt);
  }
  if (status === "disabled") {
    return and(isNull(table.deletedAt), isNotNull(table.disabledAt));
  }
  if (status === "active" || status === "password-setup-required") {
    return and(
      isNull(table.deletedAt),
      isNull(table.disabledAt),
      eq(table.isPasswordSetupRequired, status === "password-setup-required"),
    );
  }
  return isNull(table.deletedAt);
}

// Queries select only list fields and the state columns needed to project the public status.
export async function listUsers(db: DbExecutor, input: ListUsersInput) {
  return await USER_LIST.paginateOffset(input, {
    count: (where) => db.$count(users, and(getUserScope(users, input.status), where(users))),
    rows: async ({ where, orderBy, limit, offset }) => {
      const rows = await db.query.users.findMany({
        columns: {
          id: true,
          name: true,
          email: true,
          isSuperAdmin: true,
          createdAt: true,
          isPasswordSetupRequired: true,
          disabledAt: true,
          deletedAt: true,
        },
        where: {
          RAW: (table) => and(getUserScope(table, input.status), where(table)) ?? sql`false`,
        },
        orderBy,
        limit,
        offset,
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        status: getAccountState(row),
        isSuperAdmin: row.isSuperAdmin,
        createdAt: row.createdAt.toISOString(),
      }));
    },
  });
}
