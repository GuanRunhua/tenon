import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateRoleLists } from "#/lib/apis/role/get-role-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateUserLists } from "./get-user-list.api.ts";

type Input = Parameters<typeof orpcClient.user.undoDelete>[0];
type Output = Awaited<ReturnType<typeof orpcClient.user.undoDelete>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useUndoDeleteUser() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.user.undoDelete.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    // The user returns with its removed roles, which also changes role member counts.
    onSuccess: () =>
      Promise.all([invalidateUserLists(queryClient), invalidateRoleLists(queryClient)]),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The Undo toast owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.user.undoDelete(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
