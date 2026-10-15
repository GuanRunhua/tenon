import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";

// One label rule for registration, rename and the Admin forms.
export const passkeyNameSchema = z.string().trim().min(1).max(64);
export const listPasskeysInputSchema = z.void();
// Credential material stays server-side; rows written outside Admin may have no name.
export const accountPasskeySchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  createdAt: listDateTimeSchema,
});
export const listPasskeysOutputSchema = z.object({ items: z.array(accountPasskeySchema) });
export const renamePasskeyInputSchema = z.strictObject({
  passkeyId: z.uuid(),
  name: passkeyNameSchema,
});
export const renamePasskeyOutputSchema = z.object({ passkeyId: z.uuid() });
export const removePasskeyInputSchema = z.strictObject({ passkeyId: z.uuid() });
export const removePasskeyOutputSchema = z.object({ passkeyId: z.uuid() });
export type AccountPasskey = z.infer<typeof accountPasskeySchema>;
export type RenamePasskeyInput = z.infer<typeof renamePasskeyInputSchema>;
export type RemovePasskeyInput = z.infer<typeof removePasskeyInputSchema>;
