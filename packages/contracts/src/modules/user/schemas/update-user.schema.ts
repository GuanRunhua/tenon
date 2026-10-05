import type { z } from "zod";

import { userTargetSchema } from "./user-target.schema.ts";
import { userNameSchema } from "./user.schema.ts";

export const updateUserInputSchema = userTargetSchema.extend({ name: userNameSchema });

export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;
