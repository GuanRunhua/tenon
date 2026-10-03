import { z } from "zod";

import { localeSchema } from "#/common/schemas/locale.schema.ts";

export const updateLocaleInputSchema = z.strictObject({ locale: localeSchema });

export type UpdateLocaleInput = z.infer<typeof updateLocaleInputSchema>;
