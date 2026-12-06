import { inArray, or } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { roles } from "#/infra/db/schema/role.table.ts";

// History names roles by ID or by their reserved key; deleted roles still resolve with a marker.
export async function loadRoleSummaries(
  db: DbExecutor,
  { ids, keys }: { ids: readonly string[]; keys: readonly string[] },
) {
  const uniqueIds = [...new Set(ids)];
  const uniqueKeys = [...new Set(keys)];
  const rows =
    uniqueIds.length === 0 && uniqueKeys.length === 0
      ? []
      : await db
          .select({ id: roles.id, key: roles.key, name: roles.name, deletedAt: roles.deletedAt })
          .from(roles)
          .where(or(inArray(roles.id, uniqueIds), inArray(roles.key, uniqueKeys)));
  const summaries = rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    isDeleted: row.deletedAt !== null,
  }));
  return {
    byId: new Map(summaries.map((summary) => [summary.id, summary])),
    byKey: new Map(summaries.map((summary) => [summary.key, summary])),
  };
}
