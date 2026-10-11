import { defineMeta } from "@orpc/contract";

import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

export const [access, getAccess] = defineMeta("access", (incoming: AccessPolicy) => incoming);
