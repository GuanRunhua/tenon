import { z } from "zod";

import { passwordSchema } from "#/common/schemas/password.schema.ts";

export const completePasswordSetupInputSchema = z.object({
  newPassword: passwordSchema,
});

export type CompletePasswordSetupInput = z.infer<typeof completePasswordSetupInputSchema>;

export const completePasswordSetupOutputSchema = z.void();
