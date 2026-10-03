import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { removeCachedAccount } from "./me.api.ts";

export function useCompletePasswordSetup(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  return useMutation(
    orpcQuery.account.completePasswordSetup.mutationOptions({
      // The account no longer requires setup; the next layout load fetches it again.
      onSuccess: async () => {
        removeCachedAccount(queryClient);
        await options.onSuccess?.();
      },
    }),
  );
}
