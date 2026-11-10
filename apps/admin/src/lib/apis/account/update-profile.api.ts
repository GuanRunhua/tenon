import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { ACCOUNT_MUTATION_SCOPE } from "#/lib/constants/account.constants.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { setAcknowledgedAccount } from "./me.api.ts";

type Input = Parameters<typeof orpcClient.account.updateProfile>[0];
type Output = Awaited<ReturnType<typeof orpcClient.account.updateProfile>>;

// Profile writes queue with the preference writes and publish the complete ACK immediately;
// list invalidation failures cannot request another rename.
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, { input: Input; idempotencyKey: string }>({
    mutationKey: orpcQuery.account.updateProfile.mutationOptions().mutationKey,
    scope: ACCOUNT_MUTATION_SCOPE,
    mutationFn: (variables) =>
      orpcClient.account.updateProfile(variables.input, {
        context: { idempotencyKey: variables.idempotencyKey },
      }),
    onSuccess: async (account) => {
      await setAcknowledgedAccount(queryClient, account);
      await invalidateUserLists(queryClient);
    },
    retry: false,
    networkMode: "always",
  });
  // Queue the action's key with its input so the shared account scope still owns request start.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track({ input, idempotencyKey });
  }
  return { ...state, mutateAsync };
}
