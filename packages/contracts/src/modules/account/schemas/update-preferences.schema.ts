import { z } from "zod";

import { formPreferencesPatchSchema } from "./form-preferences.schema.ts";
import {
  themePresetSchema,
  themeModeSchema,
  roleColorsFieldsSchema,
  colorPolicyFieldsSchema,
  typographyFieldsSchema,
  radiusFieldsSchema,
  watermarkFieldsSchema,
  layoutPreferencesFieldsSchema,
} from "./preferences.schema.ts";

// Undefined is omission even for direct JavaScript callers; every present group needs a leaf.
function hasPreferenceValue(value: object) {
  return Object.values(value).some((field) => field !== undefined);
}
export const updatePreferencesInputSchema = z
  .strictObject({
    themePreset: themePresetSchema.optional(),
    themeMode: themeModeSchema.optional(),
    tokens: z
      .strictObject({
        colors: roleColorsFieldsSchema.partial().refine(hasPreferenceValue).optional(),
        colorPolicy: colorPolicyFieldsSchema.partial().refine(hasPreferenceValue).optional(),
        typography: typographyFieldsSchema.partial().refine(hasPreferenceValue).optional(),
        radius: radiusFieldsSchema.partial().refine(hasPreferenceValue).optional(),
      })
      .refine(hasPreferenceValue)
      .optional(),
    components: z
      .strictObject({
        watermark: watermarkFieldsSchema.partial().refine(hasPreferenceValue).optional(),
      })
      .refine(hasPreferenceValue)
      .optional(),
    layout: layoutPreferencesFieldsSchema.partial().refine(hasPreferenceValue).optional(),
    form: formPreferencesPatchSchema.optional(),
  })
  .refine(hasPreferenceValue);
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesInputSchema>;
