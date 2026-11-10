import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { refreshActiveSecurityActivity } from "./get-security-activity.api.ts";
import { invalidateAccountSessions } from "./get-sessions.api.ts";

type Input = Parameters<typeof orpcClient.account.revokeSession>[0];

// Query tracks a sanitized acknowledgement; a failed device reread never fails the confirmed write.
export function useRevokeSession() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: orpcQuery.account.revokeSession.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      refreshActiveSecurityActivity(queryClient);
      return invalidateAccountSessions(queryClient);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.account.revokeSession(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
