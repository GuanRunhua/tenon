import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";

import { invalidateEmailTemplateLists } from "./get-email-template-list.api.ts";
import { invalidateEmailTemplates } from "./get-email-template.api.ts";

type Input = Parameters<typeof orpcClient.email.sendTestEmail>[0];
type Output = Awaited<ReturnType<typeof orpcClient.email.sendTestEmail>>;

// The transport owns raw input; Query tracks only its result Promise and successful invalidation.
export function useSendTestEmail() {
  const queryClient = useQueryClient();
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<Output, TenonClientError, Promise<Output>>({
    mutationKey: orpcQuery.email.sendTestEmail.mutationOptions().mutationKey,
    mutationFn: (result) => result,
    onSuccess: () =>
      Promise.all([
        invalidateEmailTemplateLists(queryClient),
        invalidateEmailTemplates(queryClient),
      ]),
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
  // The action owns this key so a manual retry can replay its original result.
  function mutateAsync(input: Input, idempotencyKey: string) {
    return track(orpcClient.email.sendTestEmail(input, { context: { idempotencyKey } }));
  }
  return { ...state, mutateAsync };
}
