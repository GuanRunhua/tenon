import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { invalidateUserLists } from "./get-user-list.api.ts";

type Input = Parameters<typeof orpcClient.user.update>[0];
type Output = Awaited<ReturnType<typeof orpcClient.user.update>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useUpdateUser() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.user.update.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      // Editing the caller's own record changes the account name; the read never holds the write.
      invalidateCurrentAccount(queryClient);
      return invalidateUserLists(queryClient);
    },
    // An edit conflict means the opened row was stale; a reopened editor reads the refreshed one.
    onError: (error) =>
      error instanceof TenonRemoteException && error.code === TENON_ERRORS.EDIT_CONFLICT.code
        ? invalidateUserLists(queryClient)
        : undefined,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.user.update(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
