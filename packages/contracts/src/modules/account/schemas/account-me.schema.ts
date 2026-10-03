import { z } from "zod";

import { localeSchema } from "#/common/schemas/locale.schema.ts";

export const accountMeInputSchema = z.void();

export const accountMeOutputSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  isPasswordSetupRequired: z.boolean(),
  locale: localeSchema,
});
