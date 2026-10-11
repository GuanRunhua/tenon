import type { AppAbility } from "#/permissions/ability.factory.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";
import type {
  Authorization,
  AuthorizationContext,
} from "#/permissions/types/authorization.types.ts";

// Catalog validation prevents unknown keys from matching broader CASL rules.
export function hasPermission(ability: AppAbility, permission: Permission): boolean {
  if (!PERMISSIONS.includes(permission)) {
    return false;
  }
  const separator = permission.indexOf(".");
  return ability.can(permission.slice(separator + 1), permission.slice(0, separator));
}

// This checks business privileges only; API authentication/account-state checks run separately.
export function isAuthorized(actor: AuthorizationContext, authorization: Authorization): boolean {
  if (authorization === AUTHORIZATION.NONE) {
    return true;
  }
  if (authorization === AUTHORIZATION.SUPER_ADMIN) {
    return actor.isSuperAdmin;
  }
  return hasPermission(actor.ability, authorization);
}
