import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { applyAppearancePatch } from "#/lib/utils/appearance-patch.util.ts";

import { usePreferenceMutation } from "./hooks/use-preference-mutation.ts";

// Appearance writes queue with the other account self-writes and publish the complete ACK.
export function useUpdatePreferences() {
  const { mutationKey } = orpcQuery.account.updatePreferences.mutationOptions();
  return usePreferenceMutation({
    mutationKey,
    request: orpcClient.account.updatePreferences,
    getLocalPatch: (input, account) => ({
      preferences: applyAppearancePatch(account.preferences, input),
    }),
  });
}
