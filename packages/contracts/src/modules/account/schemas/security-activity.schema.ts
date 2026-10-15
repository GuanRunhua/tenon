import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { createCursorPageSchema } from "#/common/schemas/page.schema.ts";
import {
  auditActionSchema,
  auditOutcomeSchema,
} from "#/modules/audit-log/schemas/audit-log.schema.ts";

// Scope, ordering and page size are server-owned; clients supply only the previous position.
export const listSecurityActivityInputSchema = z.strictObject({ after: z.string().optional() });
export const securityActivitySchema = z.strictObject({
  id: z.uuid(),
  occurredAt: listDateTimeSchema,
  action: auditActionSchema,
  outcome: auditOutcomeSchema,
  errorCode: z.string().nullable(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  administratorName: z.string().nullable(),
  revokedSessionCount: z.int().min(0).nullable(),
  affectedUserAgent: z.string().nullable(),
  passkeyName: z.string().nullable(),
});
export const listSecurityActivityOutputSchema = createCursorPageSchema(securityActivitySchema);
export type SecurityActivity = z.infer<typeof securityActivitySchema>;
export type ListSecurityActivityInput = z.infer<typeof listSecurityActivityInputSchema>;
export type ListSecurityActivityOutput = z.infer<typeof listSecurityActivityOutputSchema>;
