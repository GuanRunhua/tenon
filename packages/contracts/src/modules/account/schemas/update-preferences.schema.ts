import { z } from "zod";

import { formPreferencesPatchSchema } from "./form-preferences.schema.ts";
import {
  appearanceOptionsFieldsSchema,
  brandColorSchema,
  layoutPreferencesFieldsSchema,
  themeModeSchema,
} from "./preferences.schema.ts";

// A present patch must contain an actual value, including for direct JavaScript callers.
function hasPreferenceValue(value: object) {
  return Object.values(value).some((field) => field !== undefined);
}

export const updatePreferencesInputSchema = z
  .strictObject({
    ...appearanceOptionsFieldsSchema.partial().shape,
    form: formPreferencesPatchSchema.optional(),
    themeMode: themeModeSchema.optional(),
    brandColor: brandColorSchema.optional(),
    layout: layoutPreferencesFieldsSchema.partial().refine(hasPreferenceValue).optional(),
  })
  .refine(hasPreferenceValue);

export type UpdatePreferencesInput = z.infer<typeof updatePreferencesInputSchema>;
