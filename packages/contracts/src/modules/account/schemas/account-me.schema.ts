import { z } from "zod";

export const accountMeInputSchema = z.void();

export const accountMeOutputSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  isPasswordSetupRequired: z.boolean(),
});
