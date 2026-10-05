import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { useUserMutation } from "./hooks/use-user-mutation.ts";

// This procedure owns its generated key and native request; shared tracking never caches its input.
export function useDisableUser() {
  return useUserMutation(orpcQuery.user.disable.mutationOptions(), orpcClient.user.disable);
}
