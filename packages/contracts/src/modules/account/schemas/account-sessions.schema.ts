import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";

export const listSessionsInputSchema = z.void();
export const accountSessionSchema = z.object({
  id: z.uuid(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: listDateTimeSchema,
  lastActiveAt: listDateTimeSchema,
  isCurrent: z.boolean(),
});
export const listSessionsOutputSchema = z.object({ items: z.array(accountSessionSchema) });
export const revokeSessionInputSchema = z.strictObject({ sessionId: z.uuid() });
export const revokeSessionOutputSchema = z.void();
export const revokeOtherSessionsInputSchema = z.void();
export const revokeOtherSessionsOutputSchema = z.void();
export type AccountSession = z.infer<typeof accountSessionSchema>;
export type RevokeSessionInput = z.infer<typeof revokeSessionInputSchema>;
