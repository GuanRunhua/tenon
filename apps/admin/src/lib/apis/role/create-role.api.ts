import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateRoleLists } from "./get-role-list.api.ts";

type Input = Parameters<typeof orpcClient.role.create>[0];
type Output = Awaited<ReturnType<typeof orpcClient.role.create>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useCreateRole() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.role.create.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () =>
      Promise.all([invalidateRoleLists(queryClient), invalidateUserLists(queryClient)]),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.role.create(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
