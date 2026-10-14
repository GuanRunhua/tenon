import { eq, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";

// The supplied transaction makes a successful sign-in stamp inseparable from its audit record.
export async function recordLastSignIn(db: DbExecutor, userId: string) {
  await db
    .update(users)
    .set({ lastSignInAt: sql`now()`, updatedAt: users.updatedAt })
    .where(eq(users.id, userId));
}
