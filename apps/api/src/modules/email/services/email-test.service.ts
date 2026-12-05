import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import { createEmailIdempotencyKey } from "#/infra/email/utils/email-idempotency.util.ts";
import { renderEmailMessage } from "#/infra/email/utils/email-message.util.ts";
import { IdempotentReplay } from "#/infra/idempotency/utils/idempotency-record.util.ts";
import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import { runAuditedOperation } from "#/modules/audit-log/services/audit-log.service.ts";
import type {
  AuditedOperationResult,
  AuditOperationMetadata,
  AuditRequest,
} from "#/modules/audit-log/types/audit-log.types.ts";
import { findEmailMessageOutcome } from "#/modules/email/services/email-message.service.ts";
import type { SendTestEmailInput } from "@tenon/contracts";
import {
  TENON_ERRORS,
  TenonBusinessException,
  TenonConflictException,
  TenonUnauthorizedException,
} from "@tenon/exceptions";

// The recipient and language are the whole record of a test send, accepted or rejected.
type TestEmailAuditDetails = Pick<SendTestEmailInput, "recipient" | "locale">;

// A super administrator's test email to any address proves the configured provider delivers.
// The accepted request is audited before the send; a replay reads the saved outcome without
// sending again.
export async function sendTestEmail(
  db: DbExecutor,
  sendEmail: SendEmail | undefined,
  config: Config,
  request: AuditRequest,
  actor: Actor | null,
  input: SendTestEmailInput,
) {
  if (!actor) {
    throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
  }
  const details = { recipient: input.recipient, locale: input.locale };
  const emailOptions = request.idempotency
    ? {
        requestId: request.requestId,
        traceId: request.traceId,
        idempotencyKey: request.idempotency.key,
        actor: { id: request.actorId, procedure: request.idempotency.procedure },
      }
    : { requestId: request.requestId, traceId: request.traceId };
  try {
    const send = await runAuditedOperation(
      db,
      request,
      {
        action: "email.sendTest",
        targetType: "email",
        failureDetails: details,
      } satisfies AuditOperationMetadata<TestEmailAuditDetails>,
      async (): Promise<
        AuditedOperationResult<SendEmail, Record<string, never>, TestEmailAuditDetails>
      > => {
        if (sendEmail === undefined) {
          throw new TenonConflictException(TENON_ERRORS.EMAIL_UNAVAILABLE);
        }
        return { ack: null, result: sendEmail, changes: {}, details };
      },
    );
    const outcome = await send(
      renderEmailMessage("email.test", {
        locale: input.locale,
        assetBaseUrl: config.EMAIL_ASSET_BASE_URL,
        to: input.recipient,
        userId: null,
        sentAt: `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
        senderName: actor.name,
      }),
      emailOptions,
    );
    if (outcome.status === "failed") {
      throw new TenonBusinessException(TENON_ERRORS.EMAIL_DELIVERY_FAILED, {
        data: { kind: outcome.kind },
      });
    }
  } catch (error) {
    if (!(error instanceof IdempotentReplay)) {
      throw error;
    }
    const idempotencyKey = await createEmailIdempotencyKey(
      { templateKey: "email.test", recipient: input.recipient },
      emailOptions,
    );
    const outcome = await findEmailMessageOutcome(db, idempotencyKey);
    if (outcome?.status === "sent") {
      return;
    }
    if (outcome?.status === "failed") {
      // Stored failure metadata enters the validated public error envelope here.
      throw new TenonBusinessException(TENON_ERRORS.EMAIL_DELIVERY_FAILED, {
        data: TENON_ERRORS.EMAIL_DELIVERY_FAILED.data.parse({ kind: outcome.failureKind }),
      });
    }
    throw new TenonConflictException(TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED);
  }
}
