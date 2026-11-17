import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import type { EmailMessage, EmailMessageStatus, EmailSendStatus } from "@tenon/contracts";

// One presentation map per recorded enum serves cells, the Sheet and generated filter labels.
// A delivery event's type is one of the statuses, so the timeline reads this map too.
export const EMAIL_MESSAGE_STATUS_OPTIONS = {
  sent: { label: "email:statuses.sent", tone: "info" },
  delivered: { label: "email:statuses.delivered", tone: "success" },
  "delivery-delayed": { label: "email:statuses.delivery-delayed", tone: "warning" },
  bounced: { label: "email:statuses.bounced", tone: "error" },
  complained: { label: "email:statuses.complained", tone: "error" },
  "delivery-failed": { label: "email:statuses.delivery-failed", tone: "error" },
  suppressed: { label: "email:statuses.suppressed", tone: "error" },
  submitted: { label: "email:statuses.submitted", tone: "info" },
  "send-failed": { label: "email:statuses.send-failed", tone: "error" },
  sending: { label: "email:statuses.sending", tone: "info" },
  unknown: { label: "email:statuses.unknown", tone: "warning" },
} as const satisfies EnumOptions<EmailMessageStatus>;

// What the sender recorded, worded as the statuses a record shows before any delivery event.
export const EMAIL_SEND_STATUS_OPTIONS = {
  sending: { label: "email:sendStatuses.sending", tone: "info" },
  sent: { label: "email:sendStatuses.sent", tone: "info" },
  failed: { label: "email:sendStatuses.failed", tone: "error" },
} as const satisfies EnumOptions<EmailSendStatus>;

export const EMAIL_FAILURE_KIND_OPTIONS = {
  transient: { label: "email:failureKinds.transient" },
  "rate-limited": { label: "email:failureKinds.rate-limited" },
  quota: { label: "email:failureKinds.quota" },
  rejected: { label: "email:failureKinds.rejected" },
} as const satisfies EnumOptions<NonNullable<EmailMessage["failureKind"]>>;
