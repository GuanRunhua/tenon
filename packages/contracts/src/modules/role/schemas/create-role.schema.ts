import { z } from "zod";

import { roleKeySchema, roleNameSchema, rolePermissionsSchema } from "./role.schema.ts";
export const createRoleInputSchema = z.strictObject({
  key: roleKeySchema,
  nameEn: roleNameSchema,
  nameZh: roleNameSchema.optional(),
  permissions: rolePermissionsSchema,
});
export type CreateRoleInput = z.infer<typeof createRoleInputSchema>;
