import type { AppAbility } from "#/permissions/ability.factory.ts";
import type { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";

export type Authorization = Permission | (typeof AUTHORIZATION)[keyof typeof AUTHORIZATION];

export type AuthorizationContext = {
  ability: AppAbility;
  isSuperAdmin: boolean;
};
