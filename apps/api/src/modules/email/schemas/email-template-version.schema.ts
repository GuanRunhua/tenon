import { z } from "zod";

const emailContentPartSchema = z.object({
  subject: z.string().min(1),
  html: z.string().min(1),
  text: z.string().min(1),
});

export const emailTemplateContentSchema = z.object({
  en: emailContentPartSchema,
  "zh-CN": emailContentPartSchema,
});
