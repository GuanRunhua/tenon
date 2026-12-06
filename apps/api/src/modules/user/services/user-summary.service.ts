import { inArray } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";

// History names users by their current values, so soft-deleted accounts resolve and carry a marker.
export async function loadUserSummaries(db: DbExecutor, userIds: readonly string[]) {
  const ids = [...new Set(userIds)];
  const rows =
    ids.length === 0
      ? []
      : await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            deletedAt: users.deletedAt,
          })
          .from(users)
          .where(inArray(users.id, ids));
  return new Map(
    rows.map((row) => [
      row.id,
      { id: row.id, name: row.name, email: row.email, isDeleted: row.deletedAt !== null },
    ]),
  );
}
