import { and, eq, like } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { sessions, verifications } from "#/infra/db/schema/auth.table.ts";

// Session revocation also closes the password-reset path; other verification purposes survive.
export async function revokeAccountAccess(db: DbExecutor, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await revokePasswordResetTokens(db, userId);
}

export async function revokePasswordResetTokens(db: DbExecutor, userId: string) {
  await db
    .delete(verifications)
    .where(
      and(eq(verifications.value, userId), like(verifications.identifier, "reset-password:%")),
    );
}
