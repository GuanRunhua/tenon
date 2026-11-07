import {
  EMAIL_ATTEMPT_TIMEOUT_MS,
  EMAIL_DELIVERY_BUDGET_MS,
  EMAIL_MAX_ATTEMPTS,
  EMAIL_RETRY_DELAYS_MS,
} from "#/infra/email/constants/email-delivery.constants.ts";
import type {
  EmailAttemptResult,
  EmailMessage,
  EmailProvider,
} from "#/infra/email/types/email.types.ts";

export async function sendWithRetry(
  provider: EmailProvider,
  message: EmailMessage,
  options: { idempotencyKey: string; recordId: string | null },
): Promise<{ result: EmailAttemptResult; attempts: number }> {
  const startedAt = Date.now();
  for (let attempts = 1; ; attempts++) {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.min(EMAIL_ATTEMPT_TIMEOUT_MS, EMAIL_DELIVERY_BUDGET_MS - (Date.now() - startedAt)),
    );
    const result = await provider
      .attempt(message, { ...options, signal: controller.signal })
      .finally(() => clearTimeout(timeout));
    if (
      result.ok ||
      result.kind === "quota" ||
      result.kind === "rejected" ||
      attempts === EMAIL_MAX_ATTEMPTS ||
      (!provider.idempotent &&
        result.kind === "transient" &&
        (controller.signal.aborted || result.httpStatus === undefined))
    ) {
      return { result, attempts };
    }
    const delay =
      result.kind === "rate-limited" && result.retryAfterMs !== undefined
        ? result.retryAfterMs
        : EMAIL_RETRY_DELAYS_MS[attempts - 1];
    if (delay === undefined || delay >= EMAIL_DELIVERY_BUDGET_MS - (Date.now() - startedAt)) {
      return { result, attempts };
    }
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
    if (Date.now() - startedAt >= EMAIL_DELIVERY_BUDGET_MS) {
      return { result, attempts };
    }
  }
}
