import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

import { parseNativeAuthResult } from "./utils/parse-native-auth-result.util.ts";

const signInResultSchema = z.union([
  z.object({ twoFactorRedirect: z.literal(true), twoFactorMethods: z.array(z.string()) }),
  z.object({ token: z.string(), user: z.unknown() }),
]);
type SignInResult = { twoFactorMethods: string[] } | null;

// Password success can create a challenge; only completed authentication retires the old account.
export function useSignIn(
  options: {
    onSuccess?: () => Promise<void>;
  } = {},
) {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<SignInResult, TenonClientError, Promise<SignInResult>>({
    mutationKey: ["auth", "sign-in"],
    mutationFn: (result) => result,
    meta: { sessionRecovery: false },
    onSuccess: async (result) => {
      if (result) {
        return;
      } else {
        removeCachedAccount(queryClient);
        await options.onSuccess?.();
      }
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // Keep credentials and native session output outside Query's variables, data and callbacks.
  function mutateAsync(value: { email: string; password: string }) {
    const result = authClient.signIn.email(value, AUTH_FETCH_OPTIONS).then((response) => {
      const parsed = parseNativeAuthResult(signInResultSchema, response);
      return "twoFactorRedirect" in parsed ? { twoFactorMethods: parsed.twoFactorMethods } : null;
    });
    return track(result);
  }
  return { ...state, mutateAsync };
}
