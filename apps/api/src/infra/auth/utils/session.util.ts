import { and, desc, eq, gt, ne, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { sessions } from "#/infra/db/schema/auth.table.ts";
import {
  TENON_ERRORS,
  TenonNotFoundException,
  TenonUnauthorizedException,
} from "@tenon/exceptions";

// Re-read after the caller row lock, including expiry, so revoked in-flight requests cannot write.
// Transaction time predates lock waits; expiry must use this separate statement's clock.
export async function requireCurrentSession(
  db: DbExecutor,
  userId: string,
  sessionId: string | null,
) {
  if (!sessionId) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  const current = await db.query.sessions.findFirst({
    columns: { id: true },
    where: {
      RAW: (table) =>
        and(
          eq(table.id, sessionId),
          eq(table.userId, userId),
          gt(table.expiresAt, sql`statement_timestamp()`),
        ) ?? sql`false`,
    },
  });
  if (!current) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return current.id;
}

// Safe device rows have no native session token and include old-but-unexpired sessions.
export async function listOwnSessions(db: DbExecutor, userId: string, sessionId: string | null) {
  const rows = await db.query.sessions.findMany({
    columns: { id: true, ipAddress: true, userAgent: true, createdAt: true, updatedAt: true },
    where: {
      RAW: (table) => and(eq(table.userId, userId), gt(table.expiresAt, sql`now()`)) ?? sql`false`,
    },
    orderBy: (table) => [desc(table.updatedAt), desc(table.id)],
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      ipAddress: row.ipAddress || null,
      userAgent: row.userAgent || null,
      createdAt: row.createdAt.toISOString(),
      lastActiveAt: row.updatedAt.toISOString(),
      isCurrent: row.id === sessionId,
    })),
  };
}

// SQL compares UUID values rather than spelling, so an uppercase current UUID stays protected.
export async function revokeOwnSession(
  db: DbExecutor,
  userId: string,
  currentSessionId: string,
  sessionId: string,
) {
  const removed = await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.userId, userId),
        ne(sessions.id, currentSessionId),
      ),
    )
    .returning({ id: sessions.id });
  if (removed.length === 0) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
}

// Expired rows go too; callers read the device list for what remains.
export async function revokeOtherSessions(
  db: DbExecutor,
  userId: string,
  currentSessionId: string,
) {
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId)));
}

// Administrative sign-out leaves credentials, reset links and memberships intact.
export async function revokeUserSessions(db: DbExecutor, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
