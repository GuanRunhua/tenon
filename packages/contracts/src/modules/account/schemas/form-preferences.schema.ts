import { z } from "zod";

// These are raw personal overrides: project/per-form defaults remain owned by the Admin.
export const formPreferencesFieldsSchema = z.strictObject({
  layout: z.enum(["horizontal", "vertical", "inline"]),
  labelWidth: z.int().min(80).max(240).multipleOf(8),
  labelAlign: z.enum(["left", "right"]),
  requiredMark: z.enum(["default", "optional", "hidden", "tag"]),
  variant: z.enum(["outlined", "filled", "borderless", "underlined"]),
  size: z.enum(["small", "medium", "large"]),
  labelWrap: z.enum(["wrap", "ellipsis"]),
  hasColon: z.boolean(),
});
export const formPreferencesSchema = formPreferencesFieldsSchema.partial();

// Null clears one personal property; it is never a read value or a project default.
export const formPreferencesPatchSchema = z
  .strictObject({
    layout: formPreferencesFieldsSchema.shape.layout.nullable().optional(),
    labelWidth: formPreferencesFieldsSchema.shape.labelWidth.nullable().optional(),
    labelAlign: formPreferencesFieldsSchema.shape.labelAlign.nullable().optional(),
    requiredMark: formPreferencesFieldsSchema.shape.requiredMark.nullable().optional(),
    variant: formPreferencesFieldsSchema.shape.variant.nullable().optional(),
    size: formPreferencesFieldsSchema.shape.size.nullable().optional(),
    labelWrap: formPreferencesFieldsSchema.shape.labelWrap.nullable().optional(),
    hasColon: formPreferencesFieldsSchema.shape.hasColon.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined));

export type FormPreferences = z.infer<typeof formPreferencesSchema>;
export type FormPreferencesPatch = z.infer<typeof formPreferencesPatchSchema>;
