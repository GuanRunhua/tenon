import { z } from "zod";

export const twoFactorStatusInputSchema = z.void();
export const twoFactorStatusOutputSchema = z.strictObject({
  twoFactorEnabled: z.boolean(),
  hasAuthenticator: z.boolean(),
  backupCodesRemaining: z.int().min(0),
});
export type TwoFactorStatus = z.infer<typeof twoFactorStatusOutputSchema>;
