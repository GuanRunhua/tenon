import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorWrite } from "./hooks/use-two-factor-write.ts";
import { authenticatorSchema } from "./schemas/two-factor-result.schema.ts";
import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";

// Reading the existing URI preserves the remaining backup codes.
export function useGetAuthenticatorSetup() {
  const { trackResult, ...state } = useTwoFactorWrite("get-authenticator");
  function mutateAsync(password: string) {
    return trackResult(
      authClient.twoFactor
        .getTotpUri({ password }, AUTH_FETCH_OPTIONS)
        .then((result) => parseNativeAuthResult(authenticatorSchema, result)),
    );
  }
  return { ...state, mutateAsync };
}
