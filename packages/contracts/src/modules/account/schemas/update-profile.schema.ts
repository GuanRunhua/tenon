import { z } from "zod";

import { userNameSchema } from "#/modules/user/schemas/user.schema.ts";

export const updateProfileInputSchema = z.strictObject({ name: userNameSchema });
export type UpdateProfileInput = z.infer<typeof updateProfileInputSchema>;
