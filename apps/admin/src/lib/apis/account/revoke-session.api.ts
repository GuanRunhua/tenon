import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { getAccountSessionsCacheIdentity, invalidateAccountSessions } from "./get-sessions.api.ts";
import { getAccountCacheIdentity } from "./me.api.ts";

type Input = Parameters<typeof orpcClient.account.revokeSession>[0];

// Query tracks a sanitized acknowledgement; a retired caller cannot invalidate or expire its replacement.
export function useRevokeSession() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: orpcQuery.account.revokeSession.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    const owner = getAccountCacheIdentity(queryClient);
    const generation = getAccountSessionsCacheIdentity(queryClient);
    const isCurrent = () =>
      owner !== undefined &&
      owner === getAccountCacheIdentity(queryClient) &&
      generation === getAccountSessionsCacheIdentity(queryClient);
    return track(
      orpcClient.account.revokeSession(input).then(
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
