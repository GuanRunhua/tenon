import { and, eq, ne, sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { accounts, sessions, users } from "#/infra/db/schema/auth.table.ts";
import {
  TENON_ERRORS,
  TenonInternalException,
  TenonUnauthorizedException,
} from "@tenon/exceptions";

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

// The caller supplies its transaction so account creation and its audit record commit together.
export async function insertCredentialUser(
  db: DbExecutor,
  input: Pick<typeof users.$inferInsert, "name" | "email"> & { passwordHash: string },
) {
  const [user] = await db
    .insert(users)
    .values({ name: input.name, email: input.email, isPasswordSetupRequired: true })
    .returning({ id: users.id });
  if (!user) {
    throw new TenonInternalException({ message: "Credential user insert returned no ID" });
  }
  await db.insert(accounts).values({
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: input.passwordHash,
  });
  return user;
}

// A reset returns the account to first-password setup while leaving its disabled/deleted state intact.
// Like Better Auth's reset endpoint, it also creates a credential for an account without one.
export async function setInitialPassword(db: DbExecutor, userId: string, passwordHash: string) {
  const credentials = await db
    .update(accounts)
    .set({ password: passwordHash, updatedAt: sql`now()` })
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")))
    .returning({ id: accounts.id });
  if (credentials.length === 0) {
    await db.insert(accounts).values({
      userId,
      accountId: userId,
      providerId: "credential",
      password: passwordHash,
    });
  }
  await db
    .update(users)
    .set({ isPasswordSetupRequired: true, updatedAt: sql`now()` })
    .where(eq(users.id, userId));
}

// Replaces the credential password, ends first-password setup and signs out every other session
// in one transaction. A revoked caller cannot overwrite a later administrative password reset.
export async function completeInitialPassword(
  db: DbExecutor,
  userId: string,
  keepSessionId: string,
  passwordHash: string,
) {
  return await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ isPasswordSetupRequired: users.isPasswordSetupRequired })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!target?.isPasswordSetupRequired) {
      return false;
    }
    // A separate read after the lock sees session revocations committed while this request waited.
    const session = await tx.query.sessions.findFirst({
      columns: { id: true },
      where: { id: keepSessionId, userId },
    });
    if (!session) {
      throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
    }
    await tx
      .update(users)
      .set({ isPasswordSetupRequired: false, updatedAt: sql`now()` })
      .where(eq(users.id, userId));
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
