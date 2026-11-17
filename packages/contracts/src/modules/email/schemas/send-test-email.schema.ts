import { z } from "zod";

import { localeSchema } from "#/common/schemas/locale.schema.ts";

export const sendTestEmailInputSchema = z.strictObject({
  recipient: z.email(),
  locale: localeSchema,
});
// The send is acknowledged without a body: its outcome is the delivery log record.
export const sendTestEmailOutputSchema = z.void();

export type SendTestEmailInput = z.infer<typeof sendTestEmailInputSchema>;
