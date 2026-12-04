import { z } from "zod";

import { auditTargetSchema } from "./audit-log.schema.ts";

// The user or role an operation log page is scoped to; an ID that names neither answers null.
export const getAuditTargetInputSchema = z.strictObject({ targetId: z.uuid() });
export const getAuditTargetOutputSchema = auditTargetSchema.nullable();

export type GetAuditTargetInput = z.infer<typeof getAuditTargetInputSchema>;
export type GetAuditTargetOutput = z.infer<typeof getAuditTargetOutputSchema>;
