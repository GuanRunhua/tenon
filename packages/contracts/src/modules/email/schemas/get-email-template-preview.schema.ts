import { z } from "zod";

import { localeSchema } from "#/common/schemas/locale.schema.ts";

// Any key or hash is accepted so one that names no version of the template answers NOT_FOUND.
export const getEmailTemplatePreviewInputSchema = z.strictObject({
  templateKey: z.string(),
  contentHash: z.string(),
  locale: localeSchema,
});
// One version's stored content in one language, with sample values in place of its variables.
export const getEmailTemplatePreviewOutputSchema = z.strictObject({
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});

export type GetEmailTemplatePreviewInput = z.infer<typeof getEmailTemplatePreviewInputSchema>;
export type GetEmailTemplatePreviewOutput = z.infer<typeof getEmailTemplatePreviewOutputSchema>;
