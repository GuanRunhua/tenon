import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { invalidatePasskeys } from "#/lib/apis/account/get-passkeys.api.ts";
import { refreshActiveSecurityActivity } from "#/lib/apis/account/get-security-activity.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { createAuthFailureRecorder } from "#/lib/utils/auth-exception.util.ts";

import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";
import { readPasskeyFailure } from "./utils/passkey-failure.util.ts";

// Only the new row's id leaves the native result; credential data never reaches Query.
const addedPasskeySchema = z.object({ id: z.uuid() });

export type AddPasskeyResult =
  | { outcome: "saved"; passkeyId: string }
  | { outcome: "previouslyRegistered" }
  | { outcome: "cancelled" };
type Input = { name: string; authenticatorAttachment?: "cross-platform" };

// Registration runs the native WebAuthn ceremony. A browser prompt that is cancelled, times out or
// finds this account's passkey already present is an outcome rather than a failure: the server
// keeps the password grant for another try.
export function useAddPasskey() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<AddPasskeyResult, TenonClientError, Promise<AddPasskeyResult>>({
    mutationKey: ["auth", "passkey", "add"],
    mutationFn: (result) => result,
    // The naming step does not wait for the list; a failed read keeps the saved passkey.
    onSuccess: (result) => {
      if (result.outcome === "saved") {
        refreshActiveSecurityActivity(queryClient);
        void invalidatePasskeys(queryClient);
      }
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(input: Input) {
    return track(addPasskey(input));
  }
  return { ...state, mutateAsync };
}

async function addPasskey({ name, authenticatorAttachment }: Input): Promise<AddPasskeyResult> {
  const recorder = createAuthFailureRecorder();
  const result = await authClient.passkey.addPasskey(
    { name, ...(authenticatorAttachment && { authenticatorAttachment }) },
    recorder.fetchOptions,
  );
  if (result.error) {
    const failure = readPasskeyFailure(result.error, recorder.getFailure());
    if ("exception" in failure) {
      throw failure.exception;
    }
    return failure.browserCode === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"
      ? { outcome: "previouslyRegistered" }
      : { outcome: "cancelled" };
  }
  return { outcome: "saved", passkeyId: parseNativeAuthResult(addedPasskeySchema, result.data).id };
}
