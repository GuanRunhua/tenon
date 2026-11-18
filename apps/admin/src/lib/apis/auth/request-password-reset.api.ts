import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// Submit one reset request through the native Auth adapter; the page owns its confirmation and errors.
export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: async ({ email }: { email: string }) => {
      await authClient.requestPasswordReset(
        { email, redirectTo: "/reset-password" },
        AUTH_FETCH_OPTIONS,
      );
    },
    // Offline, the request fails at once instead of sending after the visitor has left.
    networkMode: "always",
  });
}
