import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { roleSummarySchema } from "#/modules/role/schemas/role.schema.ts";

export const USER_STATUSES = ["active", "password-setup-required", "disabled", "deleted"] as const;

export const userStatusSchema = z.enum(USER_STATUSES);

export const userNameSchema = z.string().trim().min(1).max(100);

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  status: userStatusSchema,
  isSuperAdmin: z.boolean(),
  roles: z.array(roleSummarySchema),
  createdAt: listDateTimeSchema,
});

export type UserStatus = z.infer<typeof userStatusSchema>;
export type User = z.infer<typeof userSchema>;
