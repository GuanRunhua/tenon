import { passkeyNameSchema } from "@tenon/contracts/schemas";

// Field validator for both passkey name forms: the shared contract rule, with an empty name asked
// for by name. A form-level schema would replace this wording with the generic required copy.
export function validatePasskeyName(name: string, nameRequired: string) {
  if (name.trim() === "") {
    return nameRequired;
  }
  return passkeyNameSchema.safeParse(name).error?.issues;
}
