import { z } from "zod";

export const localeSchema = z.enum(["en", "zh-CN"]);

export type Locale = z.infer<typeof localeSchema>;
