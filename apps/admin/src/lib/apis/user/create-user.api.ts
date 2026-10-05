import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { useUserMutation } from "./hooks/use-user-mutation.ts";

// This procedure owns its generated key and native request; shared tracking never caches its input.
export function useCreateUser() {
  return useUserMutation(orpcQuery.user.create.mutationOptions(), orpcClient.user.create);
}
