import { sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import {
  completeInitialPassword,
  findCredentialPasswordHash,
  hashPassword,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import { loadActorPermissions } from "#/infra/auth/utils/permission.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import type {
  CompletePasswordSetupInput,
  UpdateLocaleInput,
  UpdatePreferencesInput,
} from "@tenon/contracts";
import { appearanceSchema, layoutPreferencesSchema } from "@tenon/contracts/schemas";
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
    columns: {
      id: true,
      email: true,
      name: true,
      isPasswordSetupRequired: true,
      isSuperAdmin: true,
    },
    where: { id: actor.id },
    with: {
      preferences: { columns: { locale: true, themeMode: true, brandColor: true, layout: true } },
    },
  });
  if (!account) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  return {
    id: account.id,
    email: account.email,
    name: account.name,
    isPasswordSetupRequired: account.isPasswordSetupRequired,
    isSuperAdmin: account.isSuperAdmin,
    ...projectPreferences(account.preferences),
    permissions: await loadActorPermissions(db, account),
  };
}

// Old or future layout keys are inert on read; known fields still validate and writes stay strict.
const storedLayoutSchema = layoutPreferencesSchema.strip().prefault({});

// Output defaults complete sparse storage without letting retired keys prevent account recovery.
function projectPreferences(
  preferences?: Pick<
    typeof userPreferences.$inferSelect,
    "locale" | "themeMode" | "brandColor" | "layout"
  > | null,
) {
  return {
    locale: preferences?.locale ?? "en",
    appearance: appearanceSchema.parse({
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
};

type PreferencePatch = UpdatePreferencesInput & Partial<UpdateLocaleInput>;

// Both preference operations share one atomic write and project the row returned by that write.
async function savePreferences(db: DbExecutor, actor: Actor | null, patch: PreferencePatch) {
  const account = await getCurrentAccount(db, actor);
  // One explicit column projection serves insert and update; undefined leaves an existing value alone.
  const columns = {
    locale: patch.locale,
    themeMode: patch.themeMode,
    brandColor: patch.brandColor,
    layout: patch.layout,
  };
  const [preferences] = await db
    .insert(userPreferences)
    .values({ userId: account.id, ...columns })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        ...columns,
        layout:
          patch.layout === undefined
            ? undefined
            : sql`${userPreferences.layout} || ${JSON.stringify(patch.layout)}::jsonb`,
        updatedAt: sql`now()`,
      },
    })
    .returning(PREFERENCE_COLUMNS);
  if (!preferences) {
    throw new TenonInternalException({ message: "Preference update returned no row" });
  }
  return { ...account, ...projectPreferences(preferences) };
}

// Locale changes cannot write appearance fields or authentication records.
export function updateLocale(db: DbExecutor, actor: Actor | null, input: UpdateLocaleInput) {
  return savePreferences(db, actor, { locale: input.locale });
}

// The shared writer merges JSONB inside PostgreSQL, including concurrent first saves.
export function updatePreferences(
  db: DbExecutor,
  actor: Actor | null,
  input: UpdatePreferencesInput,
) {
  return savePreferences(db, actor, {
    themeMode: input.themeMode,
    brandColor: input.brandColor,
    layout: input.layout,
  });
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
