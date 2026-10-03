import { and, eq, ne, sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { accounts, sessions, users } from "#/infra/db/schema/auth.table.ts";

// Better Auth's configured hasher, so a password set outside its endpoints still verifies at
// sign-in on Node and Workers.
export async function hashPassword(auth: Auth, password: string) {
  return (await auth.$context).password.hash(password);
}

export async function verifyPassword(auth: Auth, hash: string, password: string) {
  return (await auth.$context).password.verify({ hash, password });
}

export async function findCredentialPasswordHash(db: DbExecutor, userId: string) {
  const credential = await db.query.accounts.findFirst({
    columns: { password: true },
    where: { userId, providerId: "credential" },
  });
  return credential?.password ?? null;
}

// Replaces the credential password, ends first-password setup and signs out every other session
// in one transaction. Returns false and changes nothing once setup is no longer pending, so of two
// concurrent calls only one succeeds.
export async function completeInitialPassword(
  db: DbExecutor,
  userId: string,
  keepSessionId: string,
  passwordHash: string,
) {
  return await db.transaction(async (tx) => {
    const completed = await tx
      .update(users)
      .set({ isPasswordSetupRequired: false, updatedAt: sql`now()` })
      .where(and(eq(users.id, userId), eq(users.isPasswordSetupRequired, true)))
      .returning({ id: users.id });
    if (completed.length === 0) {
      return false;
    }
    await tx
      .update(accounts)
      .set({ password: passwordHash, updatedAt: sql`now()` })
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
    await tx
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId)));
    return true;
  });
}
