import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorMutation } from "./hooks/use-two-factor-mutation.ts";
import { enrolmentSchema } from "./schemas/two-factor-result.schema.ts";
import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";

// Password-confirmed setup creates an unverified row even for email-only enrolment.
export function useEnableTwoFactor() {
  const { trackResult, ...state } = useTwoFactorMutation("enable");
  function mutateAsync(password: string) {
    return trackResult(
      authClient.twoFactor
        .enable({ password, method: "totp" }, AUTH_FETCH_OPTIONS)
        .then((result) => parseNativeAuthResult(enrolmentSchema, result)),
    );
  }
  return { ...state, mutateAsync };
}
