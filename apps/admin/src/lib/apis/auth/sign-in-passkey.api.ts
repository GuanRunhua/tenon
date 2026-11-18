import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { createAuthFailureRecorder } from "#/lib/utils/auth-exception.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";
import { readPasskeyFailure } from "./utils/passkey-failure.util.ts";

const signInResultSchema = z.object({
  session: z.object({ id: z.string() }),
  user: z.object({ id: z.string() }),
});
type SignInPasskeyResult = "signedIn" | "cancelled";

// Passkey sign-in completes authentication in one step; a dismissed or replaced browser prompt is a
// quiet outcome, and only a created session retires the previous account.
export function useSignInPasskey(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<SignInPasskeyResult, TenonClientError, Promise<SignInPasskeyResult>>({
    mutationKey: ["auth", "sign-in", "passkey"],
    mutationFn: (result) => result,
    meta: { sessionRecovery: false },
    onSuccess: async (result) => {
      if (result === "signedIn") {
        removeCachedAccount(queryClient);
        await options.onSuccess?.();
      }
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // Autofill waits for the browser's own passkey suggestion on the email field.
  function mutateAsync(input: { autoFill: boolean }) {
    return track(signInWithPasskey(input.autoFill));
  }
  return { ...state, mutateAsync };
}

async function signInWithPasskey(autoFill: boolean): Promise<SignInPasskeyResult> {
  const recorder = createAuthFailureRecorder();
  const result = await authClient.signIn
    .passkey({ autoFill, returnWebAuthnResponse: true }, recorder.fetchOptions)
    .catch((error: unknown) => {
      // Autofill reads its options in the background when the page opens; nobody asked for it.
      if (autoFill) {
        return undefined;
      }
      throw error;
    });
  if (result === undefined) {
    return "cancelled";
  }
  // Autofill sent no verification: the options read failed or offered nothing, or the user
  // dismissed the browser prompt. Only a verification records its failure.
  if (autoFill && !("webauthn" in result) && recorder.getFailure() === undefined) {
    return "cancelled";
  }
  if (result.error) {
    const failure = readPasskeyFailure(result.error, recorder.getFailure());
    if ("browserCode" in failure) {
      return "cancelled";
    }
    if (
      failure.exception instanceof TenonRemoteException &&
      failure.exception.code === TENON_ERRORS.PASSKEY_NOT_FOUND.code &&
      "webauthn" in result
    ) {
      signalUnknownPasskey(result.webauthn.response.id);
    }
    throw failure.exception;
  }
  parseNativeAuthResult(signInResultSchema, result.data);
  return "signedIn";
}

// Lets the password manager drop a passkey this site no longer recognizes, so autofill stops
// offering it. The RP ID is this page's host because BETTER_AUTH_URL is the Admin origin; browsers
// without the Signal API skip it.
function signalUnknownPasskey(credentialId: string) {
  if ("signalUnknownCredential" in PublicKeyCredential) {
    void PublicKeyCredential.signalUnknownCredential({
      rpId: window.location.hostname,
      credentialId,
    }).catch(() => undefined);
  }
}
