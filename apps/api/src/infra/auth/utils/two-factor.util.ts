import { and, eq, inArray, like, or } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { twoFactors, users, verifications } from "#/infra/db/schema/auth.table.ts";
import type { TwoFactorStatus } from "@tenon/contracts";
import { TenonInternalException } from "@tenon/exceptions";

// Keep factor secrets and code lists behind auth infrastructure; the account receives only their count.
export async function loadTwoFactorStatus(
  db: DbExecutor,
  auth: Auth,
  userId: string,
): Promise<TwoFactorStatus> {
  const user = await db.query.users.findFirst({
    columns: { twoFactorEnabled: true },
    where: { id: userId },
  });
  if (!user?.twoFactorEnabled) {
    return { twoFactorEnabled: false, hasAuthenticator: false, backupCodesRemaining: 0 };
  }
  const factor = await db.query.twoFactors.findFirst({
    columns: { verified: true },
    where: { userId },
  });
  if (!factor) {
    throw new TenonInternalException({ message: "Enabled two-factor account has no factor" });
  }
  const { backupCodes } = await auth.api.viewBackupCodes({ body: { userId } });
  return {
    twoFactorEnabled: true,
    hasAuthenticator: factor.verified,
    backupCodesRemaining: backupCodes.length,
  };
}

// The caller's credential-reset transaction clears rows and all outstanding factor challenge purposes.
export async function clearTwoFactorCredentials(db: DbExecutor, userId: string) {
  await db.update(users).set({ twoFactorEnabled: false }).where(eq(users.id, userId));
  await db.delete(twoFactors).where(eq(twoFactors.userId, userId));
  const challenges = await db
    .delete(verifications)
    .where(and(eq(verifications.value, userId), like(verifications.identifier, "2fa-%")))
    .returning({ identifier: verifications.identifier });
  const identifiers = challenges.flatMap(({ identifier }) => [
    `2fa-attempts-${identifier}`,
    `2fa-otp-${identifier}`,
  ]);
  await db
    .delete(verifications)
    .where(
      or(
        like(verifications.identifier, `2fa-otp-${userId}!%`),
        identifiers.length > 0 ? inArray(verifications.identifier, identifiers) : undefined,
      ),
    );
}
