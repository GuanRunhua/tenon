import { z } from "zod";

export const signInOptionsInputSchema = z.void();

export const signInOptionsOutputSchema = z.object({
  canResetPassword: z.boolean(),
  canUseEmailCode: z.boolean(),
});
