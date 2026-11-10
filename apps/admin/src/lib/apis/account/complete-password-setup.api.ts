import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { removeCachedAccount } from "./me.api.ts";

type Input = Parameters<typeof orpcClient.account.completePasswordSetup>[0];

// Keep the initial password out of Query while retaining the caller's acknowledged navigation.
export function useCompletePasswordSetup(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: orpcQuery.account.completePasswordSetup.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    // The account no longer requires setup; the next layout load fetches it again.
    onSuccess: async () => {
      removeCachedAccount(queryClient);
      await options.onSuccess?.();
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.account.completePasswordSetup(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
