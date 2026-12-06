import { z } from "zod";

import { passwordSchema } from "#/common/schemas/password.schema.ts";

import { userTargetSchema } from "./user-target.schema.ts";

export const resetUserPasswordInputSchema = userTargetSchema.extend({
  newPassword: passwordSchema,
  isPasswordResetEmailRequested: z.boolean().default(false),
});

export type ResetUserPasswordInput = z.infer<typeof resetUserPasswordInputSchema>;

export const resetUserPasswordOutputSchema = userTargetSchema.extend({
  passwordResetEmailStatus: z.enum(["sent", "failed"]).optional(),
});
