import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

type Input = Pick<Parameters<typeof authClient.resetPassword>[0], "newPassword" | "token">;

// Native transport owns the password and token; Query tracks only the acknowledgement Promise. A
// successful reset runs the caller's transition without repeating the acknowledged write.
export function useResetPassword(options: { onSuccess?: () => Promise<void> } = {}) {
  const {
    mutate: track,
    mutateAsync: _mutateAsync,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationFn: (result) => result,
    onSuccess: () => options.onSuccess?.(),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // Query keeps a rejection in the mutation state, so callers need no catch.
  function mutate(input: Input) {
    track(authClient.resetPassword(input, AUTH_FETCH_OPTIONS).then(() => undefined));
  }
  return { ...state, mutate };
}
