import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { usePreferenceMutation } from "./hooks/use-preference-mutation.ts";

// Appearance writes use the same session guard and complete-account cache lifecycle as locale writes.
export function useUpdatePreferences() {
  const { mutationKey } = orpcQuery.account.updatePreferences.mutationOptions();
  return usePreferenceMutation({ mutationKey, request: orpcClient.account.updatePreferences });
}
