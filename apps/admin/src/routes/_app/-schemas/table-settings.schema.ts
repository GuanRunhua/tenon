import { z } from "zod";

import { TABLE_SETTINGS_VERSION } from "#/routes/_app/-constants/table-settings.constants.ts";

export const tableSettingsSchema = z.strictObject({
  order: z.array(z.string()).optional(),
  hidden: z.array(z.string()).optional(),
  pinning: z.strictObject({ start: z.array(z.string()), end: z.array(z.string()) }).optional(),
  sizes: z.record(z.string(), z.number()).optional(),
  // Reserved for density's later control; column Reset already preserves this preference.
  density: z.enum(["compact", "standard", "comfortable"]).optional(),
});
export const tableSettingsCacheSchema = tableSettingsSchema.extend({
  version: z.literal(TABLE_SETTINGS_VERSION),
  savedAt: z.number().nonnegative(),
});
