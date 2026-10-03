import { ORPCError } from "@orpc/server";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import {
  completeInitialPassword,
  findCredentialPasswordHash,
  hashPassword,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import type { CompletePasswordSetupInput } from "@tenon/contracts";

export async function getCurrentAccount(db: DbExecutor, actor: Actor | null) {
  if (!actor) {
    throw new ORPCError("UNAUTHORIZED");
  }
  const account = await db.query.users.findFirst({
    columns: { id: true, email: true, name: true, isPasswordSetupRequired: true },
    where: { id: actor.id },
  });
  if (!account) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return account;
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
    throw new ORPCError("UNAUTHORIZED");
  }
  if (!actor.isPasswordSetupRequired) {
    throw new ORPCError("PASSWORD_SETUP_NOT_REQUIRED");
  }
  const currentHash = await findCredentialPasswordHash(db, actor.id);
  if (!currentHash) {
    throw new Error("Pending account has no credential password");
  }
  if (await verifyPassword(auth, currentHash, input.newPassword)) {
    throw new ORPCError("PASSWORD_REUSED");
  }
  const newHash = await hashPassword(auth, input.newPassword);
  // A concurrent call may have completed setup since this request's session was read.
  if (!(await completeInitialPassword(db, actor.id, sessionId, newHash))) {
    throw new ORPCError("PASSWORD_SETUP_NOT_REQUIRED");
  }
}

// Password reset sends its link by email, so it is available only with a mail provider.
export function getSignInOptions(config: Config) {
  return { canResetPassword: config.MAIL_PROVIDER !== undefined };
}
