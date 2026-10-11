import type { defineAbilityFor, Permission } from "@tenon/contracts/permissions";
import { hasPermission } from "@tenon/contracts/permissions";
import { TENON_ERRORS, TenonForbiddenException } from "@tenon/exceptions";

// A local route guard prevents a denied page from mounting its server-data consumers.
export function requirePermission(
  context: { ability: ReturnType<typeof defineAbilityFor> },
  permission: Permission,
) {
  if (!hasPermission(context.ability, permission)) {
    throw new TenonForbiddenException(TENON_ERRORS.FORBIDDEN);
  }
}
