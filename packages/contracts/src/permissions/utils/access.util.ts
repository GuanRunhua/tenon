import { defineMeta } from "@orpc/contract";

import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";

// "signed-in" admits accounts pending first-password setup; "authenticated" does not.
// oxlint-disable-next-line typescript/no-redundant-type-constituents -- Permission expands when the intentionally empty catalog gains its first entry.
export type Access = "public" | "signed-in" | "authenticated" | Permission;

export const [access, getAccess] = defineMeta("access", (incoming: Access) => incoming);
