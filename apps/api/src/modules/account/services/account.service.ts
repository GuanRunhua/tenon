import type { SQL } from "drizzle-orm";
import { eq, sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import {
  listOwnPasskeys,
  removeOwnPasskey,
  renameOwnPasskey,
} from "#/infra/auth/utils/passkey.util.ts";
import {
  completeInitialPassword,
  findCredentialPasswordHash,
  hashPassword,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import { loadActorPermissions } from "#/infra/auth/utils/permission.util.ts";
import {
  listOwnSessions,
  deleteOwnSession,
  deleteOtherSessions,
} from "#/infra/auth/utils/session.util.ts";
import { loadTwoFactorStatus } from "#/infra/auth/utils/two-factor.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import {
  claimIdempotencyRecord,
  IdempotentReplay,
  saveIdempotencyResponse,
} from "#/infra/idempotency/utils/idempotency-record.util.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import type { AccountAuditedOperationResult } from "#/modules/account/types/account-audit.types.ts";
import { runAuditedOperation } from "#/modules/audit-log/services/audit-log.service.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import { lockCurrentUser, updateOwnUser } from "#/modules/user/services/user.service.ts";
import type {
  UserAuditOperationMetadata,
  UserAuditedOperationResult,
} from "#/modules/user/types/user-audit.types.ts";
import type {
  CompletePasswordSetupInput,
  UpdateLocaleInput,
  UpdatePreferencesInput,
  UpdateProfileInput,
  RevokeSessionInput,
  RemovePasskeyInput,
  RenamePasskeyInput,
} from "@tenon/contracts";
import {
  preferencesSchema,
  personalTokensSchema,
  personalComponentsSchema,
  watermarkSchema,
  formPreferencesSchema,
  layoutPreferencesSchema,
} from "@tenon/contracts/schemas";
import {
  TENON_ERRORS,
  TenonBusinessException,
  TenonInternalException,
  TenonUnauthorizedException,
  TenonValidationException,
  toValidationIssues,
} from "@tenon/exceptions";

// Read only the signed-in account fields that the public account contract exposes.
export async function getCurrentAccount(db: DbExecutor, actor: Actor | null) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  const account = await db.query.users.findFirst({
    columns: {
      id: true,
      email: true,
      name: true,
      lastSignInAt: true,
      isPasswordSetupRequired: true,
      isSuperAdmin: true,
    },
    where: { id: actor.id },
    with: {
      preferences: {
        columns: {
          locale: true,
          preferences: true,
        },
      },
    },
  });
  if (!account) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    lastSignInAt: account.lastSignInAt?.toISOString() ?? null,
    isPasswordSetupRequired: account.isPasswordSetupRequired,
    isSuperAdmin: account.isSuperAdmin,
    ...projectPreferences(account.preferences),
    permissions: await loadActorPermissions(db, account),
  };
}

// Reads drop unknown stored leaves at every known group; malformed known values still fail.
const storedTokensSchema = personalTokensSchema
  .extend({
    colors: personalTokensSchema.shape.colors.unwrap().strip().prefault({}),
    colorPolicy: personalTokensSchema.shape.colorPolicy.unwrap().strip().prefault({}),
    typography: personalTokensSchema.shape.typography.unwrap().strip().prefault({}),
    radius: personalTokensSchema.shape.radius.unwrap().strip().prefault({}),
  })
  .strip();
const storedPreferencesSchema = preferencesSchema
  .extend({
    tokens: storedTokensSchema.prefault({}),
    components: personalComponentsSchema
      .extend({ watermark: watermarkSchema.strip().prefault({}) })
      .strip()
      .prefault({}),
    layout: layoutPreferencesSchema.strip().prefault({}),
    form: formPreferencesSchema.strip().prefault({}),
  })
  .strip();

// Complete the public read without changing sparse saved intent or consulting obsolete columns.
function projectPreferences(
  row?: Pick<typeof userPreferences.$inferSelect, "locale" | "preferences"> | null,
) {
  return {
    locale: row?.locale ?? "en",
    preferences: storedPreferencesSchema.parse(row?.preferences ?? {}),
  };
}
const PREFERENCE_COLUMNS = {
  locale: userPreferences.locale,
  preferences: userPreferences.preferences,
};
type PreferencePatch = UpdatePreferencesInput & Partial<UpdateLocaleInput>;

// Merge submitted leaves against the locked JSONB value; missing groups are objects, Form null deletes.
function mergePreferenceSql(current: SQL, patch: object, isForm = false): SQL {
  let result = current;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }
    if (isForm && value === null) {
      result = sql`(${result} - ${key})`;
    } else {
      const next =
        typeof value === "object" && value !== null
          ? mergePreferenceSql(
              sql`coalesce(${current}->${key}, '{}'::jsonb)`,
              value,
              key === "form",
            )
          : sql`${JSON.stringify(value)}::jsonb`;
      result = sql`jsonb_set(${result}, array[${key}]::text[], ${next}, true)`;
    }
  }
  return result;
}

// New patches claim before ensure/lock/merge/validate; replays only read the current account.
async function savePreferences(
  db: DbExecutor,
  actor: Actor | null,
  patch: PreferencePatch,
  idempotency?: IdempotencyRequest,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return db.transaction(async (tx) => {
    try {
      if (idempotency) {
        await claimIdempotencyRecord(tx, idempotency);
      }
    } catch (error) {
      if (error instanceof IdempotentReplay) {
        return getCurrentAccount(tx, actor);
      }
      throw error;
    }
    await tx
      .insert(userPreferences)
      .values({ userId: actor.id })
      .onConflictDoNothing({ target: userPreferences.userId });
    const [previous] = await tx
      .select(PREFERENCE_COLUMNS)
      .from(userPreferences)
      .where(eq(userPreferences.userId, actor.id))
      .for("update");
    if (!previous) {
      throw new TenonInternalException({ message: "Preference lock returned no row" });
    }
    const account = await getCurrentAccount(tx, actor);
    const { locale, ...input } = patch;
    const expression = mergePreferenceSql(sql`${userPreferences.preferences}`, input);
    const [row] = await tx
      .update(userPreferences)
      .set({ locale, preferences: expression })
      .where(eq(userPreferences.userId, actor.id))
      .returning(PREFERENCE_COLUMNS);
    if (!row) {
      throw new TenonInternalException({ message: "Preference update returned no row" });
    }
    const projected = projectPreferences(row);
    const watermark = projected.preferences.components.watermark;
    // A later empty account name cannot block an unrelated language save.
    if (
      locale === undefined &&
      watermark.isEnabled &&
      !watermark.text.trim() &&
      !watermark.hasTime &&
      !(watermark.hasAccountName && account.name.trim())
    ) {
      throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
        data: {
          issues: toValidationIssues([
            { code: "custom", path: ["components", "watermark", "text"] },
          ]),
        },
      });
    }
    return { ...account, ...projected };
  });
}

// Locale changes cannot write appearance fields or authentication records.
export function updateLocale(
  db: DbExecutor,
  actor: Actor | null,
  input: UpdateLocaleInput,
  idempotency?: IdempotencyRequest,
) {
  return savePreferences(db, actor, { locale: input.locale }, idempotency);
}

// The shared writer validates and merges sparse intent against the locked current row.
export function updatePreferences(
  db: DbExecutor,
  actor: Actor | null,
  input: UpdatePreferencesInput,
  idempotency?: IdempotencyRequest,
) {
  return savePreferences(db, actor, input, idempotency);
}

// The caller already holds a session, so the initial password is not asked for again. Better
// Auth's /change-password would require it and recreate the session when revoking others.
export async function completePasswordSetup(
  db: DbExecutor,
  auth: Auth,
  actor: Actor | null,
  sessionId: string | null,
  request: AuditRequest,
  input: CompletePasswordSetupInput,
) {
  if (!actor || !sessionId) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  const newHash = await hashPassword(auth, input.newPassword);
  await runAuditedOperation(
    db,
    request,
    { action: "user.completePasswordSetup", targetType: "user", targetId: actor.id },
    async (tx): Promise<AccountAuditedOperationResult> => {
      if (!actor.isPasswordSetupRequired) {
        throw new TenonBusinessException(TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED);
      }
      const currentHash = await findCredentialPasswordHash(tx, actor.id);
      if (!currentHash) {
        throw new TenonInternalException({ message: "Pending account has no credential password" });
      }
      if (await verifyPassword(auth, currentHash, input.newPassword)) {
        throw new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED);
      }
      if (!(await completeInitialPassword(tx, actor.id, sessionId, newHash))) {
        throw new TenonBusinessException(TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED);
      }
      return { result: undefined, changes: { passwordSetupRequired: { from: true, to: false } } };
    },
  );
}

// Password reset sends its link by email, so it is available only with an email provider.
export function getSignInOptions(config: Config) {
  return {
    canResetPassword: config.EMAIL_PROVIDER !== undefined,
    canUseEmailCode: config.EMAIL_PROVIDER !== undefined,
  };
}

// A new name and its audit commit together; a replay returns the current account instead of a stored snapshot.
export async function updateProfile(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
  request: AuditRequest,
  input: UpdateProfileInput,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  try {
    return await runAuditedOperation(
      db,
      request,
      {
        action: "user.update",
        targetType: "user",
        targetId: actor.id,
      } satisfies UserAuditOperationMetadata,
      async (
        tx,
      ): Promise<UserAuditedOperationResult<Awaited<ReturnType<typeof getCurrentAccount>>>> => {
        const changes = await updateOwnUser(tx, actor.id, sessionId, input.name);
        return { result: await getCurrentAccount(tx, actor), ack: null, changes };
      },
    );
  } catch (error) {
    if (error instanceof IdempotentReplay) {
      return getCurrentAccount(db, actor);
    }
    throw error;
  }
}

// Middleware supplies identity, while auth infrastructure projects only safe device fields.
export async function listAccountSessions(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return listOwnSessions(db, actor.id, sessionId);
}

// Own device writes serialize with administrative revocation before rechecking the current session.
export async function revokeAccountSession(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
  request: AuditRequest,
  input: RevokeSessionInput,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  await runAuditedOperation(
    db,
    request,
    { action: "user.revokeSession", targetType: "user", targetId: actor.id },
    async (tx): Promise<AccountAuditedOperationResult> => {
      const caller = await lockCurrentUser(tx, actor.id, sessionId);
      const details = await deleteOwnSession(
        tx,
        actor.id,
        caller.currentSessionId,
        input.sessionId,
      );
      return { result: undefined, changes: {}, details };
    },
  );
}

// Return actual deletion count while keeping the separately revalidated current UUID.
export async function revokeOtherAccountSessions(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
  request: AuditRequest,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  await runAuditedOperation(
    db,
    request,
    { action: "user.revokeOtherSessions", targetType: "user", targetId: actor.id },
    async (tx): Promise<AccountAuditedOperationResult> => {
      const caller = await lockCurrentUser(tx, actor.id, sessionId);
      return {
        result: undefined,
        changes: {},
        details: await deleteOtherSessions(tx, actor.id, caller.currentSessionId),
      };
    },
  );
}

// Passkey rows are auth-owned; the account sees only labels and creation times.
export async function listAccountPasskeys(db: DbExecutor, actor: Actor | null) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return listOwnPasskeys(db, actor.id);
}

// Renaming records no audit but, like other own writes, waits for the caller lock and live session.
export async function renameAccountPasskey(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
  input: RenamePasskeyInput,
  idempotency?: IdempotencyRequest,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return db.transaction(async (tx) => {
    if (idempotency) {
      await claimIdempotencyRecord(tx, idempotency);
    }
    await lockCurrentUser(tx, actor.id, sessionId);
    const ack = await renameOwnPasskey(tx, actor.id, input.passkeyId, input.name);
    if (idempotency) {
      await saveIdempotencyResponse(tx, idempotency, ack);
    }
    return ack;
  });
}

// The removal and its audit, which keeps the removed label, commit together.
export async function removeAccountPasskey(
  db: DbExecutor,
  actor: Actor | null,
  sessionId: string | null,
  request: AuditRequest,
  input: RemovePasskeyInput,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return runAuditedOperation(
    db,
    request,
    { action: "user.removePasskey", targetType: "user", targetId: actor.id },
    async (tx): Promise<AccountAuditedOperationResult<{ passkeyId: string }>> => {
      await lockCurrentUser(tx, actor.id, sessionId);
      const removed = await removeOwnPasskey(tx, actor.id, input.passkeyId);
      return {
        result: { passkeyId: removed.id },
        changes: {},
        details: removed.name === null ? {} : { passkeyName: removed.name },
      };
    },
  );
}

// The protected account policy supplies a fully authenticated actor; credentials stay infra-owned.
export async function getTwoFactorStatus(db: DbExecutor, auth: Auth, actor: Actor | null) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return loadTwoFactorStatus(db, auth, actor.id);
}
