import { useMutation, useQueryClient } from "@tanstack/react-query";

import { refreshAccountAfterWrite } from "#/lib/apis/account/me.api.ts";
import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateRoleLists } from "./get-role-list.api.ts";

type Input = Parameters<typeof orpcClient.role.addMembers>[0];
type Output = Awaited<ReturnType<typeof orpcClient.role.addMembers>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useAddRoleMembers() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.role.addMembers.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () =>
      Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)]),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    return track(refreshAccountAfterWrite(queryClient, () => orpcClient.role.addMembers(input)));
  }
  return { ...state, mutateAsync };
}
