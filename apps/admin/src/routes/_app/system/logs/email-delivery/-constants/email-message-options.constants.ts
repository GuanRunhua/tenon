import type {
  EnumLabel,
  EnumOptions,
} from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import type {
  EmailMessage,
  EmailMessageStatus,
  EmailSendStatus,
  EmailTemplateKey,
  Locale,
} from "@tenon/contracts";

// One presentation map per recorded enum serves cells, the Sheet and generated filter labels.
// A delivery event's type is one of the statuses, so the timeline reads this map too.
export const EMAIL_MESSAGE_STATUS_OPTIONS = {
  sent: { label: "email:statuses.sent", tone: "info" },
  delivered: { label: "email:statuses.delivered", tone: "positive" },
  "delivery-delayed": { label: "email:statuses.delivery-delayed", tone: "warning" },
  bounced: { label: "email:statuses.bounced", tone: "danger" },
  complained: { label: "email:statuses.complained", tone: "danger" },
  "delivery-failed": { label: "email:statuses.delivery-failed", tone: "danger" },
  suppressed: { label: "email:statuses.suppressed", tone: "danger" },
  submitted: { label: "email:statuses.submitted", tone: "info" },
  "send-failed": { label: "email:statuses.send-failed", tone: "danger" },
  sending: { label: "email:statuses.sending", tone: "warning" },
  unknown: { label: "email:statuses.unknown", tone: "warning" },
} as const satisfies EnumOptions<EmailMessageStatus>;

export const EMAIL_TEMPLATE_OPTIONS = {
  "auth.password-reset": { label: "email:templates.auth.password-reset" },
  "auth.two-factor-code": { label: "email:templates.auth.two-factor-code" },
  "user.welcome": { label: "email:templates.user.welcome" },
  "user.password-reset": { label: "email:templates.user.password-reset" },
} as const satisfies EnumOptions<EmailTemplateKey>;

// What the sender recorded, worded as the statuses a record shows before any delivery event.
export const EMAIL_SEND_STATUS_OPTIONS = {
  sending: { label: "email:sendStatuses.sending", tone: "warning" },
  sent: { label: "email:sendStatuses.sent", tone: "info" },
  failed: { label: "email:sendStatuses.failed", tone: "danger" },
} as const satisfies EnumOptions<EmailSendStatus>;

export const EMAIL_FAILURE_KIND_OPTIONS = {
  transient: { label: "email:failureKinds.transient" },
  "rate-limited": { label: "email:failureKinds.rate-limited" },
  quota: { label: "email:failureKinds.quota" },
  rejected: { label: "email:failureKinds.rejected" },
} as const satisfies EnumOptions<NonNullable<EmailMessage["failureKind"]>>;

// The language an email was written in, named as the language menu names it.
export const EMAIL_LOCALE_LABELS = {
  en: "common:language.english",
  "zh-CN": "common:language.chinese",
} as const satisfies Record<Locale, EnumLabel>;
