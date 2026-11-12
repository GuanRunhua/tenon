import { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";
import { listDateTimeSchema } from "#/common/schemas/list-date.schema.ts";
import {
  localizedTextSchema,
  localizedTextPatchSchema,
} from "#/common/schemas/localized-text.schema.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import { VALIDATION_RULES } from "@tenon/exceptions";

export const ROLE_STATUSES = ["active", "deleted"] as const;
export const roleStatusSchema = z.enum(ROLE_STATUSES);
export const roleKeySchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const roleNameSchema = z.string().trim().min(1).max(64);
export const roleNameMapSchema = localizedTextSchema.extend({
  en: roleNameSchema,
  "zh-CN": roleNameSchema.optional(),
});
export const roleNamePatchSchema = localizedTextPatchSchema.extend({
  en: roleNameSchema.optional(),
  "zh-CN": roleNameSchema.nullable().optional(),
});
export const rolePermissionsSchema = z
  .array(z.enum(PERMISSIONS))
  .refine((permissions) => new Set(permissions).size === permissions.length)
  .superRefine((permissions, context) => {
    // A write grant without its module's read grant would expose an unusable management action.
    for (const readPermission of PERMISSIONS.filter((key) => key.endsWith(".read"))) {
      const modulePrefix = readPermission.slice(0, readPermission.indexOf(".") + 1);
      if (
        permissions.some(
          (permission) => permission.startsWith(modulePrefix) && permission !== readPermission,
        ) &&
        !permissions.includes(readPermission)
      ) {
        context.addIssue({
          code: "custom",
          params: {
            rule: VALIDATION_RULES.PERMISSION_READ_REQUIRED.code,
            permission: readPermission,
          },
        });
      }
    }
  });
export const roleSummarySchema = z.object({
  id: z.uuid(),
  key: z.string(),
  name: localizedTextSchema.extend({
    en: z.string().min(1).max(64),
    "zh-CN": z.string().min(1).max(64).optional(),
  }),
});
export const roleSchema = roleSummarySchema.extend({
  status: roleStatusSchema,
  permissions: z.array(z.enum(PERMISSIONS)),
  memberCount: z.int().nonnegative(),
  createdAt: listDateTimeSchema,
  version: editVersionSchema,
});
export type Role = z.infer<typeof roleSchema>;
export type RoleSummary = z.infer<typeof roleSummarySchema>;
export type RoleStatus = z.infer<typeof roleStatusSchema>;
