import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { getAccountSessionsCacheIdentity, invalidateAccountSessions } from "./get-sessions.api.ts";
import { getAccountCacheIdentity } from "./me.api.ts";

// Keep the confirmed deletion even when the subsequent device read fails; passwords/tokens never enter Query.
export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: orpcQuery.account.revokeOtherSessions.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync() {
    const owner = getAccountCacheIdentity(queryClient);
    const generation = getAccountSessionsCacheIdentity(queryClient);
    const isCurrent = () =>
      owner !== undefined &&
      owner === getAccountCacheIdentity(queryClient) &&
      generation === getAccountSessionsCacheIdentity(queryClient);
    return track(
      orpcClient.account.revokeOtherSessions().then(
        async () => {
          if (isCurrent()) {
            await invalidateAccountSessions(queryClient);
          }
        },
        (error: unknown) => {
          if (!isCurrent()) {
            throw new TenonCommunicationException("cancelled", { cause: error });
          }
          throw error;
        },
      ),
    );
  }
  return { ...state, mutateAsync };
}
