import type { ParseKeys } from "i18next";

import type { AuditTargetType } from "@tenon/contracts";

// Fields current writers record, in reading order, with the kind that decides how a change reads.
// Records are immutable, so anything else, such as a historical field name, keeps its raw name.
export const AUDIT_FIELDS = {
  user: {
    name: { kind: "text", label: "fields.user.name" },
    email: { kind: "text", label: "fields.user.email" },
    passwordSetupRequired: { kind: "boolean", label: "fields.user.passwordSetupRequired" },
    disabled: { kind: "boolean", label: "fields.user.disabled" },
    deleted: { kind: "boolean", label: "fields.user.deleted" },
    roles: { kind: "roles", label: "fields.user.roles" },
  },
  role: {
    key: { kind: "text", label: "fields.role.key" },
    "name.en": { kind: "text", label: "fields.role.name.en" },
    "name.zh-CN": { kind: "text", label: "fields.role.name.zh-CN" },
    permissions: { kind: "permissions", label: "fields.role.permissions" },
    deleted: { kind: "boolean", label: "fields.role.deleted" },
  },
  // A test send changes no field; its recipient and language are extras.
  email: {},
} as const satisfies Record<
  AuditTargetType,
  Record<
    string,
    { kind: "text" | "boolean" | "permissions" | "roles"; label: ParseKeys<"audit-log"> }
  >
>;
