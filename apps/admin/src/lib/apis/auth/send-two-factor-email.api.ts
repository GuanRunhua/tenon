import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { useTwoFactorWrite } from "./hooks/use-two-factor-write.ts";

// Delivery availability and rate limits stay authoritative on the native endpoint.
export function useSendTwoFactorEmail() {
  const { trackResult, ...state } = useTwoFactorWrite("send-email");
  function mutateAsync() {
    return trackResult(authClient.twoFactor.sendOtp({}, AUTH_FETCH_OPTIONS).then(() => undefined));
  }
  return { ...state, mutateAsync };
}
