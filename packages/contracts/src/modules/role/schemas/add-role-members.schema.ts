import { z } from "zod";

import { roleTargetSchema } from "./role-target.schema.ts";
export const addRoleMembersInputSchema = roleTargetSchema.extend({
  userIds: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length),
});
export type AddRoleMembersInput = z.infer<typeof addRoleMembersInputSchema>;
