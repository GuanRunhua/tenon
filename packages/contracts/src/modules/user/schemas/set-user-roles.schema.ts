import { z } from "zod";

import { userTargetSchema } from "./user-target.schema.ts";
export const setUserRolesInputSchema = userTargetSchema.extend({
  roleIds: z
    .array(z.uuid())
    .max(100)
    .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length),
});
export type SetUserRolesInput = z.infer<typeof setUserRolesInputSchema>;
