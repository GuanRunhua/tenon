import { useMutation, useQueryClient } from "@tanstack/react-query";

import { refreshActiveSecurityActivity } from "#/lib/apis/account/get-security-activity.api.ts";
import { resetAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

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
    // Rotation keeps this device signed in with a new session and signs the others out. Reads sent
    // with the old cookie are cancelled, and any 401 that still arrives is verified as stale by
    // session recovery; the device list rereads from empty. Read failures keep the ACK, with their
    // Query owners offering recovery.
    onSuccess: () => {
      invalidateCurrentAccount(queryClient);
      void resetAccountSessions(queryClient);
      refreshActiveSecurityActivity(queryClient);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    const result = authClient
      .changePassword(
        {
          currentPassword: input.currentPassword,
          newPassword: input.newPassword,
          revokeOtherSessions: true,
        },
        AUTH_FETCH_OPTIONS,
      )
      .then(() => undefined);
    return track(result);
  }
  return { ...state, mutateAsync };
}
