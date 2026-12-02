import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateRoleLists } from "./get-role-list.api.ts";

type Input = Parameters<typeof orpcClient.role.undoDelete>[0];
type Output = Awaited<ReturnType<typeof orpcClient.role.undoDelete>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useUndoDeleteRole() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.role.undoDelete.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      // The role returns with its former members, possibly the caller; the account read never holds the write.
      invalidateCurrentAccount(queryClient);
      return Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)]);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The Undo toast owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.role.undoDelete(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
