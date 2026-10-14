import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import {
  confirmAccountProfile,
  getAccountCacheIdentity,
  refreshAccountAfterWrite,
} from "./me.api.ts";

type Input = Parameters<typeof orpcClient.account.updateProfile>[0];
type Output = Awaited<ReturnType<typeof orpcClient.account.updateProfile>>;

// Publish the confirmed name immediately; read/invalidation failures cannot request another rename.
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.account.updateProfile.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => invalidateUserLists(queryClient),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    const origin = getAccountCacheIdentity(queryClient);
    return track(
      refreshAccountAfterWrite(queryClient, () =>
        orpcClient.account.updateProfile(input).then(
          (account) => {
            if (origin !== undefined && origin === getAccountCacheIdentity(queryClient)) {
              confirmAccountProfile(queryClient, account);
            }
            return account;
          },
          (error: unknown) => {
            if (origin !== getAccountCacheIdentity(queryClient)) {
              throw new TenonCommunicationException("cancelled", { cause: error });
            }
            throw error;
          },
        ),
      ),
    );
  }
  return { ...state, mutateAsync };
}
