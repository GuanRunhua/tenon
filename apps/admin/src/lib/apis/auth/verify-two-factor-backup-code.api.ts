import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorVerification } from "./hooks/use-two-factor-verification.ts";

// Preserve the exact native proof; only a complete verification retires authentication caches.
export function useVerifyTwoFactorBackupCode(
  intent: "account" | "sign-in",
  options: { onSuccess?: () => Promise<void> } = {},
) {
  const { trackResult, ...state } = useTwoFactorVerification("verify-backup", intent, options);
  function mutateAsync(code: string) {
    return trackResult(
      authClient.twoFactor.verifyBackupCode({ code }, AUTH_FETCH_OPTIONS).then(() => undefined),
    );
  }
  return { ...state, mutateAsync };
}
