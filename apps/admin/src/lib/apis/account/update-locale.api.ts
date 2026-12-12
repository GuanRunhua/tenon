import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { usePreferenceMutation } from "./hooks/use-preference-mutation.ts";

// Locale writes queue with the other account self-writes and publish the complete ACK.
export function useUpdateLocale() {
  const { mutationKey } = orpcQuery.account.updateLocale.mutationOptions();
  return usePreferenceMutation({
    mutationKey,
    request: orpcClient.account.updateLocale,
    getLocalPatch: (input) => input,
  });
}
