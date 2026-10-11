import type { z } from "zod";

import { uuidSetSchema } from "#/common/schemas/uuid-set.schema.ts";

import { userTargetSchema } from "./user-target.schema.ts";
export const setUserRolesInputSchema = userTargetSchema.extend({
  roleIds: uuidSetSchema,
});
export type SetUserRolesInput = z.infer<typeof setUserRolesInputSchema>;
