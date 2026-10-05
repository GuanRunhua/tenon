import type { Actor } from "#/infra/orpc/types/request-context.types.ts";
import { PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

// Until roles exist, only a super administrator receives grants from the permission catalog.
export function getActorPermissions(actor: Pick<Actor, "isSuperAdmin"> | null): Permission[] {
  return actor?.isSuperAdmin ? [...PERMISSIONS] : [];
}
