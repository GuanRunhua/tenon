import { z } from "zod";

import { dateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { EMAIL_TEMPLATE_KEYS } from "#/modules/email/constants/email-message.constants.ts";

// A template is retired when its key stays listed for stored sends but its code is gone.
export const emailTemplateStatusSchema = z.enum(["active", "retired"]);
// The configured provider kind; null when the API has none, so no email can be sent.
export const emailProviderKindSchema = z.enum(["resend", "log"]).nullable();
// One template, keyed by its template key. `isCurrentVersionRegistered` is false while the code's current
// version has no stored version row yet, such as before the first registration or send.
export const emailTemplateSchema = z.strictObject({
  id: z.enum(EMAIL_TEMPLATE_KEYS),
  templateKey: z.enum(EMAIL_TEMPLATE_KEYS),
  status: emailTemplateStatusSchema,
  currentContentHash: z.string().nullable(),
  isCurrentVersionRegistered: z.boolean(),
  versionCount: z.int().min(0),
  lastSentAt: dateTimeSchema.nullable(),
});

export type EmailTemplateStatus = z.infer<typeof emailTemplateStatusSchema>;
export type EmailProviderKind = z.infer<typeof emailProviderKindSchema>;
export type EmailTemplate = z.infer<typeof emailTemplateSchema>;
