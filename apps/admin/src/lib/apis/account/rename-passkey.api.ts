import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidatePasskeys } from "./get-passkeys.api.ts";

type Input = Parameters<typeof orpcClient.account.renamePasskey>[0];
type Output = Awaited<ReturnType<typeof orpcClient.account.renamePasskey>>;

// Renaming is not audited, so only the passkey list rereads after the confirmed write.
export function useRenamePasskey() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.account.renamePasskey.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () => invalidatePasskeys(queryClient),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.account.renamePasskey(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
