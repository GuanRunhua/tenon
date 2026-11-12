import type { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";

import { roleTargetSchema } from "./role-target.schema.ts";
import { roleNamePatchSchema, rolePermissionsSchema } from "./role.schema.ts";
export const updateRoleInputSchema = roleTargetSchema.extend({
  name: roleNamePatchSchema,
  permissions: rolePermissionsSchema,
  version: editVersionSchema,
});
export type UpdateRoleInput = z.infer<typeof updateRoleInputSchema>;
