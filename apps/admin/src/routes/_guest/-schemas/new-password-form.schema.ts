import { z } from "zod";

import { completePasswordSetupInputSchema } from "@tenon/contracts/schemas";

// Password setup and reset share the contract's password rule; only the confirmation is UI-only.
export const newPasswordFormSchema = completePasswordSetupInputSchema
  .extend({ confirmPassword: z.string() })
  .refine(({ newPassword, confirmPassword }) => newPassword === confirmPassword, {
    path: ["confirmPassword"],
  });
