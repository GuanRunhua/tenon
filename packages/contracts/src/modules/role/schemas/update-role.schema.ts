import type { z } from "zod";

import { roleTargetSchema } from "./role-target.schema.ts";
import { roleNameSchema, rolePermissionsSchema } from "./role.schema.ts";
export const updateRoleInputSchema = roleTargetSchema.extend({
  nameEn: roleNameSchema,
  nameZh: roleNameSchema.nullable(),
  permissions: rolePermissionsSchema,
});
export type UpdateRoleInput = z.infer<typeof updateRoleInputSchema>;
