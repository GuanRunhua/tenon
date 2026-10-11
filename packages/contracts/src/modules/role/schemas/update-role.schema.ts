import type { z } from "zod";

import { roleTargetSchema } from "./role-target.schema.ts";
import { roleNamePatchSchema, rolePermissionsSchema } from "./role.schema.ts";
export const updateRoleInputSchema = roleTargetSchema.extend({
  name: roleNamePatchSchema,
  permissions: rolePermissionsSchema,
});
export type UpdateRoleInput = z.infer<typeof updateRoleInputSchema>;
