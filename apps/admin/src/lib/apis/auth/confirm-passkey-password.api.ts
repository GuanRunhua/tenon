import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// The password stays in the native request; Query records only that the server issued the
// short-lived registration grant for this session.
export function useConfirmPasskeyPassword() {
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: ["auth", "passkey", "confirm-password"],
    mutationFn: (result) => result,
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  function mutateAsync(password: string) {
    return track(
      authClient
        .$fetch("/tenon/passkey/confirm-password", {
          ...AUTH_FETCH_OPTIONS,
          method: "POST",
          body: { password },
        })
        .then(() => undefined),
    );
  }
  return { ...state, mutateAsync };
}
