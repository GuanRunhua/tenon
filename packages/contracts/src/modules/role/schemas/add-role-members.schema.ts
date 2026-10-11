import type { z } from "zod";

import { uuidSetSchema } from "#/common/schemas/uuid-set.schema.ts";

import { roleTargetSchema } from "./role-target.schema.ts";
export const addRoleMembersInputSchema = roleTargetSchema.extend({
  userIds: uuidSetSchema.min(1),
});
export type AddRoleMembersInput = z.infer<typeof addRoleMembersInputSchema>;
