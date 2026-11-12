import type { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";

import { userTargetSchema } from "./user-target.schema.ts";
import { userNameSchema } from "./user.schema.ts";

export const updateUserInputSchema = userTargetSchema.extend({
  name: userNameSchema,
  version: editVersionSchema,
});

export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;
