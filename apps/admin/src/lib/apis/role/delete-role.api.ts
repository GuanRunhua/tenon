import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { invalidateRoleLists } from "./get-role-list.api.ts";

type Input = Parameters<typeof orpcClient.role.delete>[0];
type Output = Awaited<ReturnType<typeof orpcClient.role.delete>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useDeleteRole() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.role.delete.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      // The caller's own grants may have changed; the account read never holds the write.
      invalidateCurrentAccount(queryClient);
      return Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)]);
    },
    // A member was added during the deletion; the lists show them and a reopened confirmation reads the current row.
    onError: (error) =>
      error instanceof TenonRemoteException && error.code === TENON_ERRORS.EDIT_CONFLICT.code
        ? Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)])
        : undefined,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.role.delete(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
