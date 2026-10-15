import { z } from "zod";

const totpUriSchema = z.string().regex(/^otpauth:\/\/totp\/.+[?&]secret=[A-Z2-7]+(?:&|$)/);
export const enrolmentSchema = z.object({
  totpURI: totpUriSchema,
  backupCodes: z.array(z.string().min(1)).min(1),
});
export const authenticatorSchema = z.object({ totpURI: totpUriSchema });
export const backupCodesSchema = z.object({ backupCodes: z.array(z.string().min(1)).min(1) });
