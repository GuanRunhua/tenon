import { useMutation, useQueryClient } from "@tanstack/react-query";

import { refreshAccountAfterWrite } from "#/lib/apis/account/me.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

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
    onSuccess: () => invalidateUserLists(queryClient),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    return track(refreshAccountAfterWrite(queryClient, () => orpcClient.user.update(input)));
  }
  return { ...state, mutateAsync };
}
