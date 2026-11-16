import type { z } from "zod";

import type { EmailEventType } from "@tenon/contracts";
import type { Locale } from "@tenon/contracts/schemas";
import type { EmailTemplateKey } from "@tenon/email-templates";
import type { TENON_ERRORS } from "@tenon/exceptions";

export type EmailFailureKind = z.infer<typeof TENON_ERRORS.EMAIL_DELIVERY_FAILED.data>["kind"];

export type EmailMessage = {
  templateKey: EmailTemplateKey;
  templateContentHash: string;
  locale: Locale;
  to: string;
  userId: string | null;
  subject: string;
  html: string;
  text: string;
};

export type EmailSendOptions = { requestId?: string; traceId?: string } & (
  | { idempotencyKey: string; actor: { id: string; procedure: string } }
  | { idempotencyKey?: never; actor?: never }
);

export type SendEmail = (
  message: EmailMessage,
  options?: EmailSendOptions,
) => Promise<
  | { status: "sent"; idempotencyKey: string; recordId: string | null }
  | { status: "failed"; kind: EmailFailureKind; idempotencyKey: string; recordId: string | null }
  | { status: "skipped"; reason: "duplicate" | "throttled" }
>;

export type EmailAttemptResult =
  | { ok: true; providerMessageId: string }
  | ({ ok: false; providerCode?: string; httpStatus?: number } & (
      | { kind: "transient" }
      | { kind: "rate-limited"; retryAfterMs?: number }
      | { kind: "quota" }
      | { kind: "rejected"; providerCode: string }
    ));

export type EmailProvider = {
  idempotent: boolean;
  attempt: (
    message: EmailMessage,
    options: { signal: AbortSignal; idempotencyKey: string; recordId: string | null },
  ) => Promise<EmailAttemptResult>;
};

export type EmailSendRecorder = {
  ensureTemplateVersion: (message: EmailMessage) => Promise<boolean>;
  begin: (
    message: EmailMessage,
    options: {
      idempotencyKey: string;
      requestId: string | null;
      throttle?: readonly { withinSeconds: number; limit: number }[];
    },
  ) => Promise<
    { status: "sending"; id: string } | { status: "skipped"; reason: "duplicate" | "throttled" }
  >;
  finish: (
    id: string,
    outcome: {
      status: "sent" | "failed";
      failureKind: EmailFailureKind | null;
      failureCode: string | null;
      attempts: number;
      providerMessageId: string | null;
    },
  ) => Promise<void>;
};

// One delivery event as a provider reported it. `emailMessageId` is the send record the provider
// was told about; `providerMessageId` is the provider's own ID for the same message.
export type EmailEventInput = {
  providerEventId: string;
  type: EmailEventType;
  occurredAt: Date;
  emailMessageId: string | undefined;
  providerMessageId: string;
  reasonType: string | null;
  reasonSubType: string | null;
  reason: string | null;
};

// Reads one webhook request: rejected when its signature fails, ignored when it is not a delivery
// event Tenon stores.
export type ReadEmailWebhook = (
  rawBody: string,
  headers: Headers,
) =>
  | { outcome: "rejected" }
  | { outcome: "ignored"; type: string }
  | { outcome: "event"; event: EmailEventInput };
