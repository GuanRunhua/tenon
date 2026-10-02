import { createMongoAbility } from "@casl/ability";

import type { Permission } from "./catalog.ts";

export function defineAbilityFor(permissions: readonly Permission[]) {
  return createMongoAbility(
    permissions.map((permission: string) => {
      const separator = permission.indexOf(".");
      return {
        subject: permission.slice(0, separator),
        action: permission.slice(separator + 1),
      };
    }),
  );
}
