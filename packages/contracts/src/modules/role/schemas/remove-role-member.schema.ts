import { z } from "zod";

import { roleTargetSchema } from "./role-target.schema.ts";
export const removeRoleMemberInputSchema = roleTargetSchema.extend({ userId: z.uuid() });
export type RemoveRoleMemberInput = z.infer<typeof removeRoleMemberInputSchema>;
