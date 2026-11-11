import { defineAbilityFor } from "@tenon/contracts/permissions";

type Ability = ReturnType<typeof defineAbilityFor>;
type Permissions = Parameters<typeof defineAbilityFor>[0];

const ACCOUNT_ABILITIES = new WeakMap<Permissions, Ability>();

// The layout runs on every navigation; the same cached grants keep the same ability, so route
// context readers (navigation, tables) see a new one only when the account's grants change.
export function getAccountAbility(permissions: Permissions): Ability {
  const cached = ACCOUNT_ABILITIES.get(permissions);
  if (cached) {
    return cached;
  }
  const ability = defineAbilityFor(permissions);
  ACCOUNT_ABILITIES.set(permissions, ability);
  return ability;
}
