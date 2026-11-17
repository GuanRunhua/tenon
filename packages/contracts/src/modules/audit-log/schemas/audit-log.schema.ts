import { z } from "zod";

import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import { localeSchema } from "#/common/schemas/locale.schema.ts";
import {
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  AUDIT_TARGET_TYPES,
} from "#/modules/audit-log/constants/audit-actions.constants.ts";
import { roleSummarySchema } from "#/modules/role/schemas/role.schema.ts";

export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export const auditTargetTypeSchema = z.enum(AUDIT_TARGET_TYPES);
export const auditOutcomeSchema = z.enum(AUDIT_OUTCOMES);
// Records are immutable, so changes stay a generic field map: historical shapes (such as the
// pre-JSONB `nameEn`) remain readable. Only known extras are typed; readers drop unknown ones.
export const auditDetailsSchema = z.strictObject({
  changes: z.record(z.string(), z.strictObject({ from: z.json(), to: z.json() })).optional(),
  addedUserIds: z.array(z.uuid()).optional(),
  removedUserIds: z.array(z.uuid()).optional(),
  setupEmailRequested: z.boolean().optional(),
  welcomeEmailRequested: z.boolean().optional(),
  passwordResetEmailRequested: z.boolean().optional(),
  twoFactorCleared: z.boolean().optional(),
  email: z.string().optional(),
  key: z.string().optional(),
  revokedSessionCount: z.int().min(0).optional(),
  affectedUserAgent: z.string().nullable().optional(),
  passkeyName: z.string().optional(),
  passkeysRemoved: z.int().min(0).optional(),
  recipient: z.string().optional(),
  locale: localeSchema.optional(),
});
// Targets carry current names, resolved when read; deleted rows remain named and marked.
export const auditTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("user"),
    name: z.string(),
    email: z.string(),
    deleted: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("role"),
    key: z.string(),
    name: roleSummarySchema.shape.name,
    deleted: z.boolean(),
  }),
]);
// Users and roles named inside details: member IDs by ID and assigned roles by their stable key.
export const auditReferencesSchema = z.strictObject({
  users: z.array(
    z.strictObject({ id: z.uuid(), name: z.string(), email: z.string(), deleted: z.boolean() }),
  ),
  roles: z.array(
    z.strictObject({ key: z.string(), name: roleSummarySchema.shape.name, deleted: z.boolean() }),
  ),
});
// `target` is null when no target exists, such as a rejected creation named by `details`.
export const auditLogSchema = z.strictObject({
  id: z.uuid(),
  occurredAt: listDateTimeSchema,
  action: auditActionSchema,
  targetType: auditTargetTypeSchema,
  targetId: z.uuid().nullable(),
  target: auditTargetSchema.nullable(),
  outcome: auditOutcomeSchema,
  errorCode: z.string().nullable(),
  actorId: z.uuid().nullable(),
  actorName: z.string().nullable(),
  actorEmail: z.string().nullable(),
  actorDeleted: z.boolean(),
  requestId: z.string(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  details: auditDetailsSchema,
  references: auditReferencesSchema,
});

export type AuditDetails = z.infer<typeof auditDetailsSchema>;
export type AuditTarget = z.infer<typeof auditTargetSchema>;
export type AuditReferences = z.infer<typeof auditReferencesSchema>;
export type AuditLog = z.infer<typeof auditLogSchema>;
