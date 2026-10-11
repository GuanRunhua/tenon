import { z } from "zod";

export const localizedTextSchema = z.strictObject({
  en: z.string().min(1),
  "zh-CN": z.string().min(1).optional(),
});
export const localizedTextPatchSchema = z.strictObject({
  en: z.string().min(1).optional(),
  "zh-CN": z.string().min(1).nullable().optional(),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;
export type LocalizedTextPatch = z.infer<typeof localizedTextPatchSchema>;
