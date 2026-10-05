import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { useUserMutation } from "./hooks/use-user-mutation.ts";

// This procedure owns its generated key and native request; shared tracking never caches its input.
export function useEnableUser() {
  return useUserMutation(orpcQuery.user.enable.mutationOptions(), orpcClient.user.enable);
}
