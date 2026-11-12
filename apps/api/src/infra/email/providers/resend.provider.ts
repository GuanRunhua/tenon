import { Resend } from "resend";
import { z } from "zod";

import type { Config } from "#/infra/config/schemas/config.schema.ts";
import { EMAIL_MESSAGE_ID_TAG } from "#/infra/email/constants/email-delivery.constants.ts";
import type { EmailProvider } from "#/infra/email/types/email.types.ts";

const resendSuccessSchema = z.object({ id: z.string().min(1) });
const resendErrorSchema = z.object({
  name: z.string().min(1),
  statusCode: z.number().int().min(100).max(599).nullable(),
});

export function createResendEmailProvider(
  config: Pick<Extract<Config, { EMAIL_PROVIDER: "resend" }>, "RESEND_API_KEY" | "EMAIL_FROM">,
): EmailProvider {
  const client = new Resend(config.RESEND_API_KEY);
  return {
    idempotent: true,
    attempt: async (message, options) => {
      try {
        const response = await client.emails.send(
          {
            from: config.EMAIL_FROM,
            to: message.to,
            subject: message.subject,
            html: message.html,
            text: message.text,
            ...(options.recordId === null
              ? {}
              : {
                  tags: [{ name: EMAIL_MESSAGE_ID_TAG, value: options.recordId }],
                }),
          },
          { signal: options.signal, idempotencyKey: options.idempotencyKey },
        );
        if (response.error === null) {
          const result = resendSuccessSchema.safeParse(response.data);
          return result.success
            ? { ok: true, providerMessageId: result.data.id }
            : { ok: false, kind: "transient", providerCode: "application_error" };
        }
        const error = resendErrorSchema.safeParse(response.error);
        if (!error.success) {
          return { ok: false, kind: "transient", providerCode: "application_error" };
        }
        const providerCode = error.data.name;
        const status = error.data.statusCode;
        const metadata = { providerCode, ...(status === null ? {} : { httpStatus: status }) };
        if (
          status === null ||
          status >= 500 ||
          (status === 409 && providerCode === "concurrent_idempotent_requests")
        ) {
          return { ok: false, kind: "transient", ...metadata };
        }
        if (
          status === 429 &&
          (providerCode === "daily_quota_exceeded" || providerCode === "monthly_quota_exceeded")
        ) {
          return { ok: false, kind: "quota", ...metadata };
        }
        if (status === 429 && providerCode === "rate_limit_exceeded") {
          const header = response.headers?.["retry-after"] ?? response.headers?.["ratelimit-reset"];
          const delay = Number(header) * 1_000;
          return {
            ok: false,
            kind: "rate-limited",
            ...metadata,
            ...(Number.isFinite(delay) ? { retryAfterMs: Math.max(0, delay) } : {}),
          };
        }
        return { ok: false, kind: "rejected", ...metadata };
      } catch {
        return { ok: false, kind: "transient", providerCode: "application_error" };
      }
    },
  };
}
