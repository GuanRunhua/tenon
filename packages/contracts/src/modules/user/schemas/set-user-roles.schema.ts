import type { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";
import { uuidSetSchema } from "#/common/schemas/uuid-set.schema.ts";

import { userTargetSchema } from "./user-target.schema.ts";
export const setUserRolesInputSchema = userTargetSchema.extend({
  roleIds: uuidSetSchema,
  version: editVersionSchema,
});
export type SetUserRolesInput = z.infer<typeof setUserRolesInputSchema>;
