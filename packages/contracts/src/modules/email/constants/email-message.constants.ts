// Append-only: a stored delivery log entry keeps its key after a template is removed.
export const EMAIL_TEMPLATE_KEYS = [
  "auth.password-reset",
  "auth.two-factor-code",
  "user.welcome",
  "user.password-reset",
  "email.test",
] as const;
// Tenon's own names for a provider's delivery events, so the store and the display share one set.
export const EMAIL_EVENT_TYPES = [
  "sent",
  "delivered",
  "delivery-delayed",
  "bounced",
  "complained",
  "delivery-failed",
  "suppressed",
] as const;
// What the sender wrote when it submitted the message; delivery events never change it.
export const EMAIL_SEND_STATUSES = ["sending", "sent", "failed"] as const;
// The status a reader sees: the latest delivery event, or one of four states without any event.
export const EMAIL_MESSAGE_STATUSES = [
  ...EMAIL_EVENT_TYPES,
  "submitted",
  "send-failed",
  "sending",
  "unknown",
] as const;

export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];
export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];
export type EmailSendStatus = (typeof EMAIL_SEND_STATUSES)[number];
export type EmailMessageStatus = (typeof EMAIL_MESSAGE_STATUSES)[number];
