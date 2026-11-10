import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateRoleLists } from "./get-role-list.api.ts";

type Input = Parameters<typeof orpcClient.role.removeMember>[0];
type Output = Awaited<ReturnType<typeof orpcClient.role.removeMember>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useRemoveRoleMember() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.role.removeMember.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => {
      // The caller's own grants may have changed; the account read never holds the write.
      invalidateCurrentAccount(queryClient);
      return Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)]);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.role.removeMember(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
