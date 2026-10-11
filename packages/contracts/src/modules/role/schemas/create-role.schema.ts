import { z } from "zod";

import { roleKeySchema, roleNameMapSchema, rolePermissionsSchema } from "./role.schema.ts";
export const createRoleInputSchema = z.strictObject({
  key: roleKeySchema,
  name: roleNameMapSchema,
  permissions: rolePermissionsSchema,
});
export type CreateRoleInput = z.infer<typeof createRoleInputSchema>;
