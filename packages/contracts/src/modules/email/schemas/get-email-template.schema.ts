import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { EMAIL_TEMPLATE_KEYS } from "#/modules/email/constants/email-message.constants.ts";

import { emailTemplateStatusSchema } from "./email-template.schema.ts";

// Any key is accepted so an unknown one answers NOT_FOUND, like a missing record.
export const getEmailTemplateInputSchema = z.strictObject({ templateKey: z.string() });
// All-time counts by the delivery log's status: bounced or complained in one, send-failed or
// delivery-failed in `failed`; `sent` counts every send record.
export const emailTemplateVersionCountsSchema = z.strictObject({
  sent: z.int().min(0),
  delivered: z.int().min(0),
  bouncedOrComplained: z.int().min(0),
  failed: z.int().min(0),
});
// A version the code serves before it is registered has no registration time or commit.
export const emailTemplateVersionSchema = z.strictObject({
  contentHash: z.string(),
  registeredAt: listDateTimeSchema.nullable(),
  commitHash: z.string().nullable(),
  isCurrent: z.boolean(),
  counts: emailTemplateVersionCountsSchema,
});
// Versions run newest first, with an unregistered current version at the top.
export const getEmailTemplateOutputSchema = z.strictObject({
  templateKey: z.enum(EMAIL_TEMPLATE_KEYS),
  status: emailTemplateStatusSchema,
  currentContentHash: z.string().nullable(),
  lastSentAt: listDateTimeSchema.nullable(),
  versions: z.array(emailTemplateVersionSchema),
});

export type GetEmailTemplateInput = z.infer<typeof getEmailTemplateInputSchema>;
export type EmailTemplateVersionCounts = z.infer<typeof emailTemplateVersionCountsSchema>;
export type EmailTemplateVersion = z.infer<typeof emailTemplateVersionSchema>;
export type GetEmailTemplateOutput = z.infer<typeof getEmailTemplateOutputSchema>;
