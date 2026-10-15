import { eq, sql } from "drizzle-orm";
import { z } from "zod";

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
  revokeOwnSession,
  revokeOtherSessions as revokeStoredOtherSessions,
} from "#/infra/auth/utils/session.util.ts";
import { loadTwoFactorStatus } from "#/infra/auth/utils/two-factor.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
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
  appearanceSchema,
  appearanceOptionsSchema,
  FORM_PREFERENCE_STORAGE_KEYS,
  formPreferencesFieldsSchema,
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
          themeMode: true,
          brandColor: true,
          layout: true,
          appearanceOptions: true,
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

// Old or future layout keys are inert on read; known fields still validate and writes stay strict.
const storedLayoutSchema = layoutPreferencesSchema.strip().prefault({});
const storedOptionsSchema = appearanceOptionsSchema.strip();
const storedFormSchema = formPreferencesSchema.strip();
const storedOptionsObjectSchema = z.record(z.string(), z.unknown());

// Output defaults complete sparse storage without letting retired keys prevent account recovery.
function projectPreferences(
  preferences?: Pick<
    typeof userPreferences.$inferSelect,
    "locale" | "themeMode" | "brandColor" | "layout" | "appearanceOptions"
  > | null,
) {
  const options = storedOptionsObjectSchema.parse(preferences?.appearanceOptions ?? {});
  const form = Object.fromEntries(
    formPreferencesFieldsSchema
      .keyof()
      .options.map((key) => [key, options[FORM_PREFERENCE_STORAGE_KEYS[key]]])
      .filter(([_key, value]) => value !== undefined),
  );
  return {
    locale: preferences?.locale ?? "en",
    appearance: appearanceSchema.parse({
      ...storedOptionsSchema.parse(options),
      form: storedFormSchema.parse(form),
      themeMode: preferences?.themeMode,
      brandColor: preferences?.brandColor,
      layout: storedLayoutSchema.parse(preferences?.layout),
    }),
  };
}

const PREFERENCE_COLUMNS = {
  locale: userPreferences.locale,
  themeMode: userPreferences.themeMode,
  brandColor: userPreferences.brandColor,
  layout: userPreferences.layout,
  appearanceOptions: userPreferences.appearanceOptions,
};

type PreferencePatch = UpdatePreferencesInput & Partial<UpdateLocaleInput>;

// A row lock serializes resulting-value validation; invalid first writes roll back their provisional row.
async function savePreferences(db: DbExecutor, actor: Actor | null, patch: PreferencePatch) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return db.transaction(async (tx) => {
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
    const { themeMode, brandColor, layout, form, locale, ...optionPatch } = patch;
    const options = Object.fromEntries(
      Object.entries(optionPatch).filter(([_key, value]) => value !== undefined),
    );
    const personalForm = { ...account.appearance.form };
    const assignments: Record<string, unknown> = { ...options };
    const deletedKeys: string[] = [];
    for (const key of formPreferencesFieldsSchema.keyof().options) {
      const value = form?.[key];
      if (value === null) {
        delete personalForm[key];
        deletedKeys.push(FORM_PREFERENCE_STORAGE_KEYS[key]);
      } else if (value !== undefined) {
        // Parsing the merged raw object below preserves the field-specific types without a cast.
        assignments[FORM_PREFERENCE_STORAGE_KEYS[key]] = value;
      }
    }
    const candidate = appearanceSchema.parse({
      ...account.appearance,
      ...options,
      ...(themeMode === undefined ? {} : { themeMode }),
      ...(brandColor === undefined ? {} : { brandColor }),
      layout: { ...account.appearance.layout, ...layout },
      form: {
        ...personalForm,
        ...Object.fromEntries(
          Object.entries(form ?? {}).filter(
            ([_key, value]) => value !== null && value !== undefined,
          ),
        ),
      },
    });
    // A later empty account name must not block an unrelated language save.
    if (
      locale === undefined &&
      candidate.isWatermarkEnabled &&
      !candidate.watermarkText.trim() &&
      !candidate.hasWatermarkTime &&
      !(candidate.hasWatermarkAccountName && account.name.trim())
    ) {
      throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
        data: { issues: toValidationIssues([{ code: "custom", path: ["watermarkText"] }]) },
      });
    }
    // Bound scalar ARRAY elements avoid a JS-array SQL tuple; unknown stored siblings stay intact.
    const deleted = sql`array[${sql.join(
      deletedKeys.map((key) => sql`${key}`),
      sql`, `,
    )}]::text[]`;
    const [preferences] = await tx
      .update(userPreferences)
      .set({
        locale,
        themeMode,
        brandColor,
        layout:
          layout === undefined
            ? undefined
            : sql`${userPreferences.layout} || ${JSON.stringify(layout)}::jsonb`,
        appearanceOptions: sql`(${userPreferences.appearanceOptions} || ${JSON.stringify(assignments)}::jsonb) - ${deleted}`,
      })
      .where(eq(userPreferences.userId, actor.id))
      .returning(PREFERENCE_COLUMNS);
    if (!preferences) {
      throw new TenonInternalException({ message: "Preference update returned no row" });
    }
    return { ...account, ...projectPreferences(preferences) };
  });
}

// Locale changes cannot write appearance fields or authentication records.
export function updateLocale(db: DbExecutor, actor: Actor | null, input: UpdateLocaleInput) {
  return savePreferences(db, actor, { locale: input.locale });
}

// The shared writer validates and merges sparse intent against the locked current row.
export function updatePreferences(
  db: DbExecutor,
  actor: Actor | null,
  input: UpdatePreferencesInput,
) {
  return savePreferences(db, actor, input);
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

// Password reset sends its link by email, so it is available only with a mail provider.
export function getSignInOptions(config: Config) {
  return {
    canResetPassword: config.MAIL_PROVIDER !== undefined,
    canUseEmailCode: config.MAIL_PROVIDER !== undefined,
  };
}

// Complete projection and audit stay inside the name-write transaction, so either failure rolls back.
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
  return runAuditedOperation(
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
      return { result: await getCurrentAccount(tx, actor), changes };
    },
  );
}

// Middleware supplies identity, while auth infrastructure projects only safe device fields.
export async function getAccountSessions(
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
      const details = await revokeOwnSession(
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
        details: await revokeStoredOtherSessions(tx, actor.id, caller.currentSessionId),
      };
    },
  );
}

// Passkey rows are auth-owned; the account sees only labels and creation times.
export async function getAccountPasskeys(db: DbExecutor, actor: Actor | null) {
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
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return db.transaction(async (tx) => {
    await lockCurrentUser(tx, actor.id, sessionId);
    return renameOwnPasskey(tx, actor.id, input.passkeyId, input.name);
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
