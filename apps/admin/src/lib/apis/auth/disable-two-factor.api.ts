import { useQueryClient } from "@tanstack/react-query";

import { refreshActiveSecurityActivity } from "#/lib/apis/account/get-security-activity.api.ts";
import { resetAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { invalidateTwoFactorStatus } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { invalidateCurrentAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorMutation } from "./hooks/use-two-factor-mutation.ts";

// Disabling rotates this session; retire every read sent with the old cookie.
export function useDisableTwoFactor() {
  const queryClient = useQueryClient();
  const { trackResult, ...state } = useTwoFactorMutation("disable", {
    onSuccess: () => {
      invalidateCurrentAccount(queryClient);
      invalidateTwoFactorStatus(queryClient);
      void resetAccountSessions(queryClient);
      refreshActiveSecurityActivity(queryClient);
    },
  });
  function mutateAsync(password: string) {
    return trackResult(
      authClient.twoFactor.disable({ password }, AUTH_FETCH_OPTIONS).then(() => undefined),
    );
  }
  return { ...state, mutateAsync };
}
