import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { GetEmailTemplatePreviewInput } from "@tenon/contracts";
import { getEmailTemplatePreviewOutputSchema } from "@tenon/contracts";

// A version's content never changes once its hash names it, so a read stays fresh for the session.
function getEmailTemplatePreviewQueryOptions(input: GetEmailTemplatePreviewInput) {
  const original = orpcQuery.email.getTemplatePreview.queryOptions({ input });
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      getEmailTemplatePreviewOutputSchema.parse(await original.queryFn(context)),
    staleTime: Infinity,
  });
}

export function useGetEmailTemplatePreview(input: GetEmailTemplatePreviewInput) {
  return useQuery(getEmailTemplatePreviewQueryOptions(input));
}

// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearEmailTemplatePreviewCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.email.getTemplatePreview.key() });
}
