import { z } from "zod";

export const getSignInOptionsInputSchema = z.void();

export const getSignInOptionsOutputSchema = z.object({
  canResetPassword: z.boolean(),
  canUseEmailCode: z.boolean(),
});
