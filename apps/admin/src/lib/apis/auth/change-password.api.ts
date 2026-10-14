import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  clearAccountSessionsCache,
  getAccountSessionsQueryOptions,
} from "#/lib/apis/account/get-sessions.api.ts";
import {
  getAccountCacheIdentity,
  retireCurrentAccountReads,
  refreshCurrentAccount,
} from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

type Input = Pick<
  Parameters<typeof authClient.changePassword>[0],
  "currentPassword" | "newPassword"
>;

// Native transport owns credentials/token; Query receives only the sanitized acknowledgement Promise.
export function useChangePassword() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: ["auth", "change-password"],
    mutationFn: (result) => result,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    const owner = getAccountCacheIdentity(queryClient);
    if (!owner) {
      return track(Promise.reject(new TenonCommunicationException("cancelled")));
    }
    const result = authClient
      .changePassword(
        {
          currentPassword: input.currentPassword,
          newPassword: input.newPassword,
          revokeOtherSessions: true,
        },
        AUTH_FETCH_OPTIONS,
      )
      .then(
        () => {
          if (getAccountCacheIdentity(queryClient) !== owner) {
            return;
          }
          retireCurrentAccountReads(queryClient);
          clearAccountSessionsCache(queryClient);
          // Read failures retain the password ACK; their existing Query owners supply read recovery.
          void refreshCurrentAccount(queryClient, { afterMutation: true }).catch(() => {});
          void queryClient.fetchQuery(getAccountSessionsQueryOptions()).catch(() => {});
        },
        (error: unknown) => {
          if (getAccountCacheIdentity(queryClient) !== owner) {
            throw new TenonCommunicationException("cancelled", { cause: error });
          }
          throw error;
        },
      );
    return track(result);
  }
  return { ...state, mutateAsync };
}
