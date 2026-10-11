import { createMongoAbility } from "@casl/ability";

import type { Permission } from "./constants/permission-catalog.constants.ts";

// API and Admin translate the same permission keys into CASL action/subject rules.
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

export type AppAbility = ReturnType<typeof defineAbilityFor>;
