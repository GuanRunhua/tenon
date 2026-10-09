import { defineMeta } from "@orpc/contract";

import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";

// "signed-in" admits accounts pending first-password setup; "authenticated" does not.
export type Access = "public" | "signed-in" | "authenticated" | "super-admin" | Permission;

export const [access, getAccess] = defineMeta("access", (incoming: Access) => incoming);
