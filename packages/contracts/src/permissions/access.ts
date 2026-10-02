import { defineMeta } from "@orpc/contract";

import type { Permission } from "./catalog.ts";

// oxlint-disable-next-line typescript/no-redundant-type-constituents -- Permission expands when the intentionally empty catalog gains its first entry.
export type Access = "public" | "authenticated" | Permission;

export const [access, getAccess] = defineMeta("access", (incoming: Access) => incoming);
