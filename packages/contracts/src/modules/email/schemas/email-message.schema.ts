import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { localeSchema } from "#/common/schemas/locale.schema.ts";
import {
  EMAIL_EVENT_TYPES,
  EMAIL_MESSAGE_STATUSES,
  EMAIL_SEND_STATUSES,
  EMAIL_TEMPLATE_KEYS,
} from "#/modules/email/constants/email-message.constants.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

// The reason fields are the provider's own words for a bounce, failure or suppression.
export const emailEventSchema = z.strictObject({
  type: z.enum(EMAIL_EVENT_TYPES),
  occurredAt: listDateTimeSchema,
  reasonType: z.string().nullable(),
  reasonSubType: z.string().nullable(),
  reason: z.string().nullable(),
});
// One sent email: `status` is what a reader sees, `sendStatus` what the sender recorded. The user
// is named by current values, and the record never holds the message body.
export const emailMessageSchema = z.strictObject({
  id: z.uuid(),
  createdAt: listDateTimeSchema,
  finishedAt: listDateTimeSchema.nullable(),
  recipient: z.string(),
  userId: z.uuid().nullable(),
  userName: z.string().nullable(),
  userDeleted: z.boolean(),
  templateKey: z.enum(EMAIL_TEMPLATE_KEYS),
  templateContentHash: z.string(),
  locale: localeSchema,
  status: z.enum(EMAIL_MESSAGE_STATUSES),
  sendStatus: z.enum(EMAIL_SEND_STATUSES),
  failureKind: TENON_ERRORS.EMAIL_DELIVERY_FAILED.data.shape.kind.nullable(),
  failureCode: z.string().nullable(),
  attempts: z.int().min(0),
  providerMessageId: z.string().nullable(),
  requestId: z.string().nullable(),
  commitHash: z.string(),
  idempotencyKey: z.string(),
  events: z.array(emailEventSchema),
});

export type EmailEvent = z.infer<typeof emailEventSchema>;
export type EmailMessage = z.infer<typeof emailMessageSchema>;
