import { useMutation } from "@tanstack/react-query";

import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

// Every native operation tracks only a void Promise, never its input or secret result.
export function useTwoFactorMutation(
  operation: string,
  options: { onSuccess?: () => void | Promise<void>; sessionRecovery?: boolean } = {},
) {
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<void, TenonClientError, Promise<void>>({
    mutationKey: ["auth", "two-factor", operation],
    mutationFn: (result) => result,
    onSuccess: options.onSuccess,
    meta: { sessionRecovery: options.sessionRecovery ?? true },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The caller receives transient secrets after Query has recorded only their acknowledgement.
  async function trackResult<Result>(request: Promise<Result>) {
    await track(request.then(() => undefined));
    return request;
  }
  return { ...state, trackResult };
}
