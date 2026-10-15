import { and, desc, eq } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { passkeys } from "#/infra/db/schema/auth.table.ts";
import { TENON_ERRORS, TenonNotFoundException } from "@tenon/exceptions";

// Safe passkey rows carry no credential material; the newest passkey comes first.
export async function listOwnPasskeys(db: DbExecutor, userId: string) {
  const rows = await db.query.passkeys.findMany({
    columns: { id: true, name: true, createdAt: true },
    where: { userId },
    orderBy: (table) => [desc(table.createdAt), desc(table.id)],
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

// Ownership is part of the statement, so another account's passkey reads as missing.
export async function renameOwnPasskey(
  db: DbExecutor,
  userId: string,
  passkeyId: string,
  name: string,
) {
  const [renamed] = await db
    .update(passkeys)
    .set({ name })
    .where(and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId)))
    .returning({ id: passkeys.id });
  if (!renamed) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  return { passkeyId: renamed.id };
}

// Returns the removed label for the caller's audit record.
export async function removeOwnPasskey(db: DbExecutor, userId: string, passkeyId: string) {
  const [removed] = await db
    .delete(passkeys)
    .where(and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId)))
    .returning({ id: passkeys.id, name: passkeys.name });
  if (!removed) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  return removed;
}

// The credential reset removes every passkey in its transaction; the count is audit impact.
export async function removeUserPasskeys(db: DbExecutor, userId: string) {
  const removed = await db
    .delete(passkeys)
    .where(eq(passkeys.userId, userId))
    .returning({ id: passkeys.id });
  return removed.length;
}
