import { eq, sql } from "drizzle-orm";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import { revokeAccountAccess } from "#/infra/auth/utils/account-access.util.ts";
import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import { readEmailLocale } from "#/infra/auth/utils/email-locale.util.ts";
import { removeUserPasskeys } from "#/infra/auth/utils/passkey.util.ts";
import { issuePasswordLink } from "#/infra/auth/utils/password-link.util.ts";
import {
  hashPassword,
  insertCredentialUser,
  setInitialPassword,
} from "#/infra/auth/utils/password.util.ts";
import { requireCurrentSession, deleteUserSessions } from "#/infra/auth/utils/session.util.ts";
import { clearTwoFactorCredentials } from "#/infra/auth/utils/two-factor.util.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import { createEmailIdempotencyKey } from "#/infra/email/utils/email-idempotency.util.ts";
import { renderEmailMessage } from "#/infra/email/utils/email-message.util.ts";
import { IdempotentReplay } from "#/infra/idempotency/utils/idempotency-record.util.ts";
import {
  findLatestSuccessAudit,
  runAuditedOperation,
} from "#/modules/audit-log/services/audit-log.service.ts";
import type { AuditRequest } from "#/modules/audit-log/types/audit-log.types.ts";
import { findEmailMessageOutcome } from "#/modules/email/services/email-message.service.ts";
import {
  loadRoleIdsByKeys,
  incrementUserVersions,
  removeUserRoles,
  replaceUserRoles,
} from "#/modules/role/services/role-membership.service.ts";
import { userDeletionAuditSchema } from "#/modules/user/schemas/user-deletion-audit.schema.ts";
import type {
  UserAuditChanges,
  UserAuditOperationMetadata,
  UserAuditedOperationResult,
} from "#/modules/user/types/user-audit.types.ts";
import { getUserOperationRejection } from "@tenon/contracts";
import type {
  SetUserRolesInput,
  CreateUserInput,
  DeleteUserOutput,
  ResetUserPasswordInput,
  UndoDeleteUserInput,
  UpdateUserInput,
  UserOperation,
  UserTarget,
} from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";
import type { Locale } from "@tenon/contracts/schemas";
import {
  TENON_ERRORS,
  TenonConflictException,
  TenonForbiddenException,
  TenonNotFoundException,
  TenonBusinessException,
  TenonUnauthorizedException,
} from "@tenon/exceptions";

// Locking is shared, while each operation applies its own state precedence before any mutation.
async function loadLockedUser(db: DbExecutor, userId: string) {
  const [target] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isSuperAdmin: users.isSuperAdmin,
      lastSignInAt: users.lastSignInAt,
      twoFactorEnabled: users.twoFactorEnabled,
      isPasswordSetupRequired: users.isPasswordSetupRequired,
      disabledAt: users.disabledAt,
      deletedAt: users.deletedAt,
      version: users.version,
    })
    .from(users)
    .where(eq(users.id, userId))
    .for("update");
  if (!target) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  return target;
}

// Translate shared target decisions under the lock, inside the original audited transaction; an
// edit form's version is compared last, so a more specific state rejection keeps precedence.
async function lockUser(
  db: DbExecutor,
  userId: string,
  actorId: string,
  operation: UserOperation,
  expectedVersion?: number,
) {
  const target = await loadLockedUser(db, userId);
  const rejection = getUserOperationRejection(
    {
      ...target,
      status: getAccountState(target),
      lastSignInAt: target.lastSignInAt?.toISOString() ?? null,
    },
    actorId,
    operation,
  );
  if (rejection?.kind === "forbidden") {
    throw new TenonForbiddenException(rejection);
  }
  if (rejection) {
    throw new TenonConflictException(rejection);
  }
  if (expectedVersion !== undefined && target.version !== expectedVersion) {
    throw new TenonConflictException(TENON_ERRORS.EDIT_CONFLICT);
  }
  return target;
}

// Only the email uniqueness constraint represents the expected concurrent-creation conflict.
function isEmailConflict(error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    cause.code === "23505" &&
    "constraint" in cause &&
    cause.constraint === "users_email_key"
  );
}

// Credential rows and their creation history use the same transaction, including duplicate-email refusals.
export async function createUser(
  db: DbExecutor,
  auth: Auth,
  request: AuditRequest,
  input: CreateUserInput,
) {
  // Hash before the audit transaction so CPU work cannot extend its lifetime.
  const passwordHash = await hashPassword(auth, input.password);
  const completed = await runAuditedOperation(
    db,
    request,
    {
      action: "user.create",
      targetType: "user",
      failureDetails: { email: input.email },
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const existing = await tx.query.users.findFirst({
        columns: { id: true, deletedAt: true },
        where: { email: input.email },
      });
      if (existing?.deletedAt) {
        throw new TenonConflictException(TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER, {
          data: { userId: existing.id },
        });
      }
      if (existing) {
        throw new TenonConflictException(TENON_ERRORS.EMAIL_TAKEN);
      }
      let created;
      try {
        created = await insertCredentialUser(tx, {
          name: input.name,
          email: input.email,
          passwordHash,
        });
      } catch (error) {
        if (isEmailConflict(error)) {
          throw new TenonConflictException(TENON_ERRORS.EMAIL_TAKEN, { cause: error });
        }
        throw error;
      }
      return {
        result: { userId: created.id },
        targetId: created.id,
        changes: {
          name: { from: null, to: input.name },
          email: { from: null, to: input.email },
          passwordSetupRequired: { from: null, to: true },
        },
      };
    },
  );
  return completed;
}

// Renaming changes no authentication fields and records an old value only when the name differs.
export async function updateUser(db: DbExecutor, request: AuditRequest, input: UpdateUserInput) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "user.update",
      targetType: "user",
      targetId: input.userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const target = await lockUser(tx, input.userId, request.actorId, "update", input.version);
      await tx
        .update(users)
        .set({ name: input.name, version: sql`${users.version} + 1` })
        .where(eq(users.id, target.id));
      return {
        result: { userId: target.id },
        changes: target.name === input.name ? {} : { name: { from: target.name, to: input.name } },
      };
    },
  );
}

// State writes share the locked object rule; restoring never clears disablement or recreates access.
export async function changeUserState(
  db: DbExecutor,
  request: AuditRequest,
  userId: string,
  operation: "disable" | "enable" | "restore",
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: `user.${operation}`,
      targetType: "user",
      targetId: userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const target = await lockUser(tx, userId, request.actorId, operation);
      const isDisablement = operation !== "restore";
      const state = isDisablement
        ? { disabledAt: operation === "disable" ? sql`now()` : null }
        : { deletedAt: null };
      // Use the stored ID: reset tokens match it as text, so the input's letter case must not reach them.
      await tx
        .update(users)
        .set({ ...state, version: sql`${users.version} + 1` })
        .where(eq(users.id, target.id));
      if (operation === "disable") {
        await revokeAccountAccess(tx, target.id);
      }
      return {
        result: { userId: target.id },
        changes: isDisablement
          ? { disabled: { from: target.disabledAt !== null, to: operation === "disable" } }
          : { deleted: { from: target.deletedAt !== null, to: false } },
      };
    },
  );
}

// Deletion revokes access and every role assignment, and returns the version it wrote: Undo sends
// it back to prove that nothing changed since.
export async function deleteUser(db: DbExecutor, request: AuditRequest, userId: string) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "user.delete",
      targetType: "user",
      targetId: userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<DeleteUserOutput>> => {
      const target = await lockUser(tx, userId, request.actorId, "delete");
      // Use the stored ID: reset tokens match it as text, so the input's letter case must not reach them.
      await tx
        .update(users)
        .set({ deletedAt: sql`now()`, version: sql`${users.version} + 1` })
        .where(eq(users.id, target.id));
      await revokeAccountAccess(tx, target.id);
      const removedRoles = await removeUserRoles(tx, target.id);
      return {
        result: { userId: target.id, version: target.version + 1 },
        changes: {
          deleted: { from: false, to: true },
          ...(removedRoles.from.length > 0 ? { roles: removedRoles } : {}),
        },
      };
    },
  );
}

// Undo reverses the actor's own latest deletion of a user untouched since: the user returns with
// the roles that deletion's audit recorded, or not at all. Sessions and reset links stay revoked.
export async function undoUserDeletion(
  db: DbExecutor,
  request: AuditRequest,
  input: UndoDeleteUserInput,
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "user.undoDelete",
      targetType: "user",
      targetId: input.userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const target = await lockUser(tx, input.userId, request.actorId, "restore", input.version);
      // Read under the user lock, so the record is the deletion that wrote the matched version.
      const deletion = await findLatestSuccessAudit(tx, "user.delete", target.id);
      // An actor reverses only grants they removed: delete-only administrators cannot assign roles.
      if (deletion?.actorId !== request.actorId) {
        throw new TenonForbiddenException(TENON_ERRORS.FORBIDDEN);
      }
      const keys = userDeletionAuditSchema.parse(deletion.details).changes.roles?.from ?? [];
      const restoredRoles = await replaceUserRoles(
        tx,
        target.id,
        await loadRoleIdsByKeys(tx, keys),
      );
      await tx
        .update(users)
        .set({ deletedAt: null, version: sql`${users.version} + 1` })
        .where(eq(users.id, target.id));
      return {
        result: { userId: target.id },
        changes: {
          deleted: { from: true, to: false },
          ...(restoredRoles.to.length > 0 ? { roles: restoredRoles } : {}),
        },
        details: { undoneAuditId: deletion.id },
      };
    },
  );
}

// A first reset invalidates access and credentials; a replay returns its original email outcome
// without resetting again or issuing another link.
export async function resetUserPassword(
  db: DbExecutor,
  auth: Auth,
  config: Config,
  sendEmail: SendEmail | undefined,
  request: AuditRequest,
  input: ResetUserPasswordInput,
) {
  // The locked state remains authoritative; hashing must not hold the target row lock.
  const passwordHash = await hashPassword(auth, input.newPassword);
  const emailOptions = request.idempotency
    ? {
        requestId: request.requestId,
        traceId: request.traceId,
        idempotencyKey: request.idempotency.key,
        actor: { id: request.actorId, procedure: request.idempotency.procedure },
      }
    : { requestId: request.requestId, traceId: request.traceId };
  try {
    const completed = await runAuditedOperation(
      db,
      request,
      {
        action: "user.resetPassword",
        targetType: "user",
        targetId: input.userId,
      } satisfies UserAuditOperationMetadata,
      async (
        tx,
      ): Promise<
        UserAuditedOperationResult<
          UserTarget & {
            delivery: { sendEmail: SendEmail; to: string; url: string; locale: Locale } | null;
          }
        >
      > => {
        const target = await lockUser(tx, input.userId, request.actorId, "resetPassword");
        const requestedSender = input.isPasswordResetEmailRequested ? sendEmail : undefined;
        // Target state precedes provider readiness, as in the welcome email's shared decision.
        if (input.isPasswordResetEmailRequested && target.disabledAt !== null) {
          throw new TenonConflictException(TENON_ERRORS.USER_STATE_CONFLICT);
        }
        if (input.isPasswordResetEmailRequested && requestedSender === undefined) {
          throw new TenonConflictException(TENON_ERRORS.EMAIL_UNAVAILABLE);
        }
        await setInitialPassword(tx, target.id, passwordHash);
        await clearTwoFactorCredentials(tx, target.id);
        const removedPasskeyCount = await removeUserPasskeys(tx, target.id);
        await revokeAccountAccess(tx, target.id);
        return {
          ack: null,
          result: {
            userId: target.id,
            delivery:
              requestedSender === undefined
                ? null
                : {
                    sendEmail: requestedSender,
                    to: target.email,
                    locale: await readEmailLocale(tx, target.id),
                    url: await issuePasswordLink(tx, {
                      userId: target.id,
                      expiresInSeconds: 24 * 60 * 60,
                      baseUrl: config.BETTER_AUTH_URL,
                    }),
                  },
          },
          details: {
            isTwoFactorCleared: target.twoFactorEnabled,
            removedPasskeyCount,
            ...(input.isPasswordResetEmailRequested && { isPasswordResetEmailRequested: true }),
          },
          changes: target.isPasswordSetupRequired
            ? {}
            : { passwordSetupRequired: { from: false, to: true } },
        };
      },
    );
    if (completed.delivery === null) {
      return { userId: completed.userId };
    }
    const outcome = await completed.delivery.sendEmail(
      renderEmailMessage("user.password-reset", {
        locale: completed.delivery.locale,
        assetBaseUrl: config.EMAIL_ASSET_BASE_URL,
        to: completed.delivery.to,
        userId: completed.userId,
        url: completed.delivery.url,
      }),
      emailOptions,
    );
    const passwordResetEmailStatus: "sent" | "failed" =
      outcome.status === "failed" ? "failed" : "sent";
    return { userId: completed.userId, passwordResetEmailStatus };
  } catch (error) {
    if (!(error instanceof IdempotentReplay)) {
      throw error;
    }
    const userId = input.userId.toLowerCase();
    if (!input.isPasswordResetEmailRequested) {
      return { userId };
    }
    const idempotencyKey = await createEmailIdempotencyKey(
      { templateKey: "user.password-reset", recipient: userId },
      emailOptions,
    );
    const outcome = await findEmailMessageOutcome(db, idempotencyKey);
    if (outcome?.status === "sent" || outcome?.status === "failed") {
      return { userId, passwordResetEmailStatus: outcome.status };
    }
    throw new TenonConflictException(TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED);
  }
}

// Authorization-only fields have their own super-admin procedure and an audited replacement set.
export async function setUserRoles(
  db: DbExecutor,
  request: AuditRequest,
  input: SetUserRolesInput,
) {
  return await runAuditedOperation(
    db,
    request,
    {
      action: "user.setRoles",
      targetType: "user",
      targetId: input.userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      await lockUser(tx, input.userId, request.actorId, "setRoles", input.version);
      const roles = await replaceUserRoles(tx, input.userId, input.roleIds);
      await incrementUserVersions(tx, [input.userId]);
      return {
        result: { userId: input.userId },
        changes: JSON.stringify(roles.from) === JSON.stringify(roles.to) ? {} : { roles },
      };
    },
  );
}
// First delivery follows the audited link commit; a replay reads the saved email outcome without sending.
export async function sendUserWelcomeEmail(
  db: DbExecutor,
  sendEmail: SendEmail | undefined,
  config: Config,
  request: AuditRequest,
  input: UserTarget,
) {
  const emailOptions = request.idempotency
    ? {
        requestId: request.requestId,
        traceId: request.traceId,
        idempotencyKey: request.idempotency.key,
        actor: { id: request.actorId, procedure: request.idempotency.procedure },
      }
    : { requestId: request.requestId, traceId: request.traceId };
  try {
    const completed = await runAuditedOperation(
      db,
      request,
      {
        action: "user.sendWelcomeEmail",
        targetType: "user",
        targetId: input.userId,
      } satisfies UserAuditOperationMetadata,
      async (
        tx,
      ): Promise<
        UserAuditedOperationResult<
          UserTarget & {
            email: string;
            url: string;
            sendEmail: SendEmail;
            locale: Locale;
          }
        >
      > => {
        const target = await lockUser(tx, input.userId, request.actorId, "sendWelcomeEmail");
        if (sendEmail === undefined) {
          throw new TenonConflictException(TENON_ERRORS.EMAIL_UNAVAILABLE);
        }
        return {
          ack: null,
          result: {
            userId: target.id,
            email: target.email,
            sendEmail,
            locale: await readEmailLocale(tx, target.id),
            url: await issuePasswordLink(tx, {
              userId: target.id,
              expiresInSeconds: 72 * 60 * 60,
              baseUrl: config.BETTER_AUTH_URL,
            }),
          },
          changes: {},
          details: { isWelcomeEmailRequested: true },
        };
      },
    );
    const outcome = await completed.sendEmail(
      renderEmailMessage("user.welcome", {
        locale: completed.locale,
        assetBaseUrl: config.EMAIL_ASSET_BASE_URL,
        to: completed.email,
        userId: completed.userId,
        url: completed.url,
      }),
      emailOptions,
    );
    if (outcome.status === "failed") {
      throw new TenonBusinessException(TENON_ERRORS.EMAIL_SEND_FAILED, {
        data: { kind: outcome.kind },
      });
    }
    return { userId: completed.userId };
  } catch (error) {
    if (!(error instanceof IdempotentReplay)) {
      throw error;
    }
    const userId = input.userId.toLowerCase();
    const idempotencyKey = await createEmailIdempotencyKey(
      { templateKey: "user.welcome", recipient: userId },
      emailOptions,
    );
    const outcome = await findEmailMessageOutcome(db, idempotencyKey);
    if (outcome?.status === "sent") {
      return { userId };
    }
    if (outcome?.status === "failed") {
      // Stored failure metadata enters the validated public error envelope here.
      throw new TenonBusinessException(TENON_ERRORS.EMAIL_SEND_FAILED, {
        data: TENON_ERRORS.EMAIL_SEND_FAILED.data.parse({ kind: outcome.failureKind }),
      });
    }
    throw new TenonConflictException(TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED);
  }
}

// Own writes bypass only the administrative matrix; locked lifecycle and session remain authoritative.
export async function lockCurrentUser(db: DbExecutor, userId: string, sessionId: string | null) {
  const target = await loadLockedUser(db, userId);
  const state = getAccountState(target);
  if (state === USER_STATUS.DELETED) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  if (state === USER_STATUS.DISABLED) {
    throw new TenonForbiddenException(TENON_ERRORS.ACCOUNT_DISABLED);
  }
  if (state === USER_STATUS.PASSWORD_SETUP_REQUIRED) {
    throw new TenonForbiddenException(TENON_ERRORS.PASSWORD_SETUP_REQUIRED);
  }
  const currentSessionId = await requireCurrentSession(db, userId, sessionId);
  return { ...target, currentSessionId };
}

// Account supplies the audit transaction; user owns its name write and exact changed-field payload.
export async function updateOwnUser(
  db: DbExecutor,
  userId: string,
  sessionId: string | null,
  name: string,
): Promise<UserAuditChanges> {
  const target = await lockCurrentUser(db, userId, sessionId);
  await db
    .update(users)
    .set({ name, version: sql`${users.version} + 1` })
    .where(eq(users.id, target.id));
  return target.name === name ? {} : { name: { from: target.name, to: name } };
}

// Session-only administration shares target protections and success/failure audit atomicity.
export async function revokeUserSessions(db: DbExecutor, request: AuditRequest, input: UserTarget) {
  return runAuditedOperation(
    db,
    request,
    {
      action: "user.revokeSessions",
      targetType: "user",
      targetId: input.userId,
    } satisfies UserAuditOperationMetadata,
    async (tx): Promise<UserAuditedOperationResult<UserTarget>> => {
      const target = await lockUser(tx, input.userId, request.actorId, "revokeSessions");
      const details = await deleteUserSessions(tx, target.id);
      return { result: { userId: target.id }, changes: {}, details };
    },
  );
}
