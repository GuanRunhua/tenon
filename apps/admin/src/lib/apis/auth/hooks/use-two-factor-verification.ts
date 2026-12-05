import { useQueryClient } from "@tanstack/react-query";

import { refreshActiveSecurityActivity } from "#/lib/apis/account/get-security-activity.api.ts";
import { resetAccountSessions } from "#/lib/apis/account/get-sessions.api.ts";
import { invalidateTwoFactorStatus } from "#/lib/apis/account/get-two-factor-status.api.ts";
import { invalidateCurrentAccount, clearSessionState } from "#/lib/apis/account/me.api.ts";

import { useTwoFactorMutation } from "./use-two-factor-mutation.ts";

// All three proofs share the same cookie/cache boundary, while their API files own native requests.
export function useTwoFactorVerification(
  operation: string,
  intent: "account" | "sign-in",
  options: { onSuccess?: () => Promise<void> } = {},
) {
  const queryClient = useQueryClient();
  return useTwoFactorMutation(operation, {
    sessionRecovery: intent !== "sign-in",
    onSuccess: async () => {
      if (intent === "sign-in") {
        clearSessionState(queryClient);
      } else {
        invalidateCurrentAccount(queryClient);
        invalidateTwoFactorStatus(queryClient);
        void resetAccountSessions(queryClient);
        refreshActiveSecurityActivity(queryClient);
      }
      await options.onSuccess?.();
    },
  });
}
