import { z } from "zod";

export const getTwoFactorStatusInputSchema = z.void();
export const getTwoFactorStatusOutputSchema = z.strictObject({
  twoFactorEnabled: z.boolean(),
  hasAuthenticator: z.boolean(),
  backupCodesRemaining: z.int().min(0),
});
export type TwoFactorStatus = z.infer<typeof getTwoFactorStatusOutputSchema>;
