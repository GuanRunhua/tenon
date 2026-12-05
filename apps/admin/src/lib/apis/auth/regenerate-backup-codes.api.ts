import { useQueryClient } from "@tanstack/react-query";

import { refreshActiveSecurityActivity } from "#/lib/apis/account/get-security-activity.api.ts";
import { invalidateTwoFactorStatus } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorMutation } from "./hooks/use-two-factor-mutation.ts";
import { backupCodesSchema } from "./schemas/two-factor-result.schema.ts";
import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";

// The replacement codes reach only the transient slip; Query keeps their ACK and safe count.
export function useRegenerateBackupCodes() {
  const queryClient = useQueryClient();
  const { trackResult, ...state } = useTwoFactorMutation("regenerate", {
    onSuccess: () => {
      invalidateTwoFactorStatus(queryClient);
      refreshActiveSecurityActivity(queryClient);
    },
  });
  function mutateAsync(password: string) {
    return trackResult(
      authClient.twoFactor
        .generateBackupCodes({ password }, AUTH_FETCH_OPTIONS)
        .then((result) => parseNativeAuthResult(backupCodesSchema, result)),
    );
  }
  return { ...state, mutateAsync };
}
