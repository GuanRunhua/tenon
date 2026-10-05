import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { useUserMutation } from "./hooks/use-user-mutation.ts";

// This procedure owns its generated key and native request; shared tracking never caches its input.
export function useRestoreUser() {
  return useUserMutation(orpcQuery.user.restore.mutationOptions(), orpcClient.user.restore);
}
