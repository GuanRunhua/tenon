import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidatePasskeys } from "./get-passkeys.api.ts";
import { refreshActiveSecurityActivity } from "./get-security-activity.api.ts";

type Input = Parameters<typeof orpcClient.account.removePasskey>[0];
type Output = Awaited<ReturnType<typeof orpcClient.account.removePasskey>>;

// Removal commits with its audit record, so a confirmed write also refreshes an active activity feed.
export function useRemovePasskey() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.account.removePasskey.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      refreshActiveSecurityActivity(queryClient);
      return invalidatePasskeys(queryClient);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.account.removePasskey(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
