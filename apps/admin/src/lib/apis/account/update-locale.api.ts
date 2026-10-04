import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { usePreferenceMutation } from "./hooks/use-preference-mutation.ts";

// Locale writes share serialization and session ownership with appearance writes.
export function useUpdateLocale() {
  const { mutationKey } = orpcQuery.account.updateLocale.mutationOptions();
  return usePreferenceMutation({ mutationKey, request: orpcClient.account.updateLocale });
}
