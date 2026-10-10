import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateUserLists } from "./get-user-list.api.ts";

type Input = Parameters<typeof orpcClient.user.sendSetupEmail>[0];
type Output = Awaited<ReturnType<typeof orpcClient.user.sendSetupEmail>>;

// The transport owns raw input; Query tracks only its sanitized result Promise and successful invalidation.
export function useSendUserSetupEmail() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.user.sendSetupEmail.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => invalidateUserLists(queryClient),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    return track(orpcClient.user.sendSetupEmail(input));
  }
  return { ...state, mutateAsync };
}
