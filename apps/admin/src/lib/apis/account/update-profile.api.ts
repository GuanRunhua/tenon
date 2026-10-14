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
  return useMutation<Output, TenonClientError, Input>({
    mutationKey: orpcQuery.account.updateProfile.mutationOptions().mutationKey,
    scope: ACCOUNT_MUTATION_SCOPE,
    mutationFn: (input) => orpcClient.account.updateProfile(input),
    onSuccess: async (account) => {
      await setAcknowledgedAccount(queryClient, account);
      await invalidateUserLists(queryClient);
    },
    retry: false,
    networkMode: "always",
  });
}
