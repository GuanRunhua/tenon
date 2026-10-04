import { sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import {
  completeInitialPassword,
  findCredentialPasswordHash,
  hashPassword,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import type { CompletePasswordSetupInput, UpdateLocaleInput } from "@tenon/contracts";
import {
  TENON_ERRORS,
  TenonBusinessException,
  TenonInternalException,
  TenonUnauthorizedException,
} from "@tenon/exceptions";

// Read only the signed-in account fields that the public account contract exposes.
export async function getCurrentAccount(db: DbExecutor, actor: Actor | null) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  const account = await db.query.users.findFirst({
    columns: { id: true, email: true, name: true, isPasswordSetupRequired: true },
    where: { id: actor.id },
    with: { preferences: { columns: { locale: true } } },
  });
  if (!account) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    isPasswordSetupRequired: account.isPasswordSetupRequired,
    locale: account.preferences?.locale ?? "en",
  };
}

// Preference writes belong to the current account and leave authentication records unchanged.
export async function updateLocale(db: DbExecutor, actor: Actor | null, input: UpdateLocaleInput) {
  const account = await getCurrentAccount(db, actor);
  await db
    .insert(userPreferences)
    .values({ userId: account.id, locale: input.locale })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { locale: input.locale, updatedAt: sql`now()` },
    });
  return { ...account, locale: input.locale };
}

// The caller already holds a session, so the initial password is not asked for again. Better
// Auth's /change-password would require it and recreate the session when revoking others.
export async function completePasswordSetup(
  db: DbExecutor,
  auth: Auth,
  actor: Actor | null,
  sessionId: string | null,
  input: CompletePasswordSetupInput,
) {
  if (!actor || !sessionId) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  if (!actor.isPasswordSetupRequired) {
    throw new TenonBusinessException(TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED);
  }
  const currentHash = await findCredentialPasswordHash(db, actor.id);
  if (!currentHash) {
    throw new TenonInternalException({ message: "Pending account has no credential password" });
  }
  if (await verifyPassword(auth, currentHash, input.newPassword)) {
    throw new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED);
  }
  const newHash = await hashPassword(auth, input.newPassword);
  // A concurrent call may have completed setup since this request's session was read.
  if (!(await completeInitialPassword(db, actor.id, sessionId, newHash))) {
    throw new TenonBusinessException(TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED);
  }
}

// Password reset sends its link by email, so it is available only with a mail provider.
export function getSignInOptions(config: Config) {
  return { canResetPassword: config.MAIL_PROVIDER !== undefined };
}
