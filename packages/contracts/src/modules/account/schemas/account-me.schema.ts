import { z } from "zod";

import { localeSchema } from "#/common/schemas/locale.schema.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";

import { appearanceSchema } from "./preferences.schema.ts";

export const accountMeInputSchema = z.void();

export const accountMeOutputSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  isPasswordSetupRequired: z.boolean(),
  isSuperAdmin: z.boolean(),
  locale: localeSchema,
  appearance: appearanceSchema,
  permissions: z.array(z.enum(PERMISSIONS)),
});
