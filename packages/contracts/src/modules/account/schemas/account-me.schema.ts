import { z } from "zod";

import { dateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { localeSchema } from "#/common/schemas/locale.schema.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";

import { preferencesSchema } from "./preferences.schema.ts";

export const accountMeInputSchema = z.void();

export const currentAccountSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  lastSignInAt: dateTimeSchema.nullable(),
  isPasswordSetupRequired: z.boolean(),
  isSuperAdmin: z.boolean(),
  locale: localeSchema,
  preferences: preferencesSchema,
  permissions: z.array(z.enum(PERMISSIONS)),
});
