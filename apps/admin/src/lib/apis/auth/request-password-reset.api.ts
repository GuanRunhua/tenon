import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: async ({ email }: { email: string }) => {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      });
      if (error) {
        throw error;
      }
    },
  });
}
