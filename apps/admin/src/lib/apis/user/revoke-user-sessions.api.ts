import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateUserLists } from "./get-user-list.api.ts";

type Input = Parameters<typeof orpcClient.user.revokeSessions>[0];
type Output = Awaited<ReturnType<typeof orpcClient.user.revokeSessions>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useRevokeUserSessions() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.user.revokeSessions.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => invalidateUserLists(queryClient),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.user.revokeSessions(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
