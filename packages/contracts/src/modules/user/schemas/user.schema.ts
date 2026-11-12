import { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";
import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { roleSummarySchema } from "#/modules/role/schemas/role.schema.ts";
import { USER_STATUSES } from "#/modules/user/constants/user-status.constants.ts";

export { USER_STATUS, USER_STATUSES } from "#/modules/user/constants/user-status.constants.ts";

export const userStatusSchema = z.enum(USER_STATUSES);

export const userNameSchema = z.string().trim().min(1).max(100);

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  status: userStatusSchema,
  isSuperAdmin: z.boolean(),
  twoFactorEnabled: z.boolean(),
  roles: z.array(roleSummarySchema),
  createdAt: listDateTimeSchema,
  lastSignInAt: listDateTimeSchema.nullable(),
  version: editVersionSchema,
});

export type UserStatus = z.infer<typeof userStatusSchema>;
export type User = z.infer<typeof userSchema>;
