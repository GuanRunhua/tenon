import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

import { EMAIL_THROTTLES } from "./constants/email-delivery.constants.ts";
import { createLogEmailProvider } from "./providers/log.provider.ts";
import { createResendEmailProvider } from "./providers/resend.provider.ts";
import type { EmailSendRecorder, SendEmail } from "./types/email.types.ts";
import { createEmailIdempotencyKey } from "./utils/email-idempotency.util.ts";
import { sendWithRetry } from "./utils/send-with-retry.util.ts";

// undefined means no provider is configured.
export function createEmailSender(
  config: Config,
  log: Logger,
  recorder: EmailSendRecorder,
): SendEmail | undefined {
  if (config.EMAIL_PROVIDER === undefined) {
    return undefined;
  }
  const resend = config.EMAIL_PROVIDER === "resend" ? createResendEmailProvider(config) : undefined;
  return async (message, options) => {
    const requestLog =
      options?.requestId === undefined
        ? log
        : log.child({
            requestId: options.requestId,
            ...(options.traceId !== undefined && { trace_id: options.traceId }),
          });
    const idempotencyKey = await createEmailIdempotencyKey(
      { templateKey: message.templateKey, recipient: message.userId ?? message.to },
      options,
    );
    const provider = resend ?? createLogEmailProvider(requestLog);
    try {
      if (await recorder.ensureTemplateVersion(message)) {
        requestLog.warn("Email template version registered outside a release", {
          template: message.templateKey,
          contentHash: message.templateContentHash,
        });
      }
    } catch {
      requestLog.error("Email record write failed", {
        phase: "template-version",
        template: message.templateKey,
        userId: message.userId,
      });
    }
    let recordId: string | null = null;
    try {
      const reservation = await recorder.begin(message, {
        idempotencyKey,
        requestId: options?.requestId ?? null,
        throttle: EMAIL_THROTTLES[message.templateKey],
      });
      if (reservation.status === "skipped") {
        requestLog.info("Email send skipped", {
          template: message.templateKey,
          reason: reservation.reason,
          userId: message.userId,
        });
        return reservation;
      }
      recordId = reservation.id;
    } catch {
      requestLog.error("Email record write failed", {
        phase: "begin",
        template: message.templateKey,
        userId: message.userId,
      });
    }
    const delivery = await sendWithRetry(provider, message, { idempotencyKey, recordId });
    if (recordId !== null) {
      try {
        await recorder.finish(recordId, {
          status: delivery.result.ok ? "sent" : "failed",
          failureKind: delivery.result.ok ? null : delivery.result.kind,
          failureCode: delivery.result.ok ? null : (delivery.result.providerCode ?? null),
          attempts: delivery.attempts,
          providerMessageId: delivery.result.ok ? delivery.result.providerMessageId : null,
        });
      } catch {
        requestLog.error("Email record write failed", {
          phase: "finish",
          template: message.templateKey,
          userId: message.userId,
        });
      }
    }
    if (delivery.result.ok) {
      return { status: "sent", idempotencyKey, recordId };
    }
    requestLog.error("Email delivery failed", {
      template: message.templateKey,
      kind: delivery.result.kind,
      providerCode: delivery.result.providerCode ?? null,
      status: delivery.result.httpStatus ?? null,
      attempts: delivery.attempts,
      idempotencyKey,
      userId: message.userId,
    });
    return { status: "failed", kind: delivery.result.kind, idempotencyKey, recordId };
  };
}
