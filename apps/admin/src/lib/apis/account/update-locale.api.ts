import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

import { setCachedAccount } from "./me.api.ts";

export function useUpdateLocale() {
  const queryClient = useQueryClient();
  return useMutation(
    orpcQuery.account.updateLocale.mutationOptions({
      // A static account query does not refetch on invalidation; replace it with the saved account.
      onSuccess: (account) => setCachedAccount(queryClient, account),
    }),
  );
}
