import { z } from "zod";

import { passwordSchema } from "#/common/schemas/password.schema.ts";

import { userNameSchema } from "./user.schema.ts";

export const createUserInputSchema = z.strictObject({
  name: userNameSchema,
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: passwordSchema,
  sendSetupEmail: z.boolean().default(false),
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;
