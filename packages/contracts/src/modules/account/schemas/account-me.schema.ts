import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { localeSchema } from "#/common/schemas/locale.schema.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";

import { preferencesSchema } from "./preferences.schema.ts";

export const accountMeInputSchema = z.void();

export const accountMeOutputSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  lastSignInAt: listDateTimeSchema.nullable(),
  isPasswordSetupRequired: z.boolean(),
  isSuperAdmin: z.boolean(),
  locale: localeSchema,
  preferences: preferencesSchema,
  permissions: z.array(z.enum(PERMISSIONS)),
});
