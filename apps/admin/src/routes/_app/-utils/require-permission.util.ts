import type { defineAbilityFor, Permission } from "@tenon/contracts/permissions";
import { TENON_ERRORS, TenonForbiddenException } from "@tenon/exceptions";

// A local route guard prevents a denied page from mounting its server-data consumers.
export function requirePermission(
  context: { ability: ReturnType<typeof defineAbilityFor> },
  permission: Permission,
) {
  const separator = permission.indexOf(".");
  if (!context.ability.can(permission.slice(separator + 1), permission.slice(0, separator))) {
    throw new TenonForbiddenException(TENON_ERRORS.FORBIDDEN);
  }
}
