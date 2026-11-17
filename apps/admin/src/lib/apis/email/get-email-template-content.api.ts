import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { GetEmailTemplateContentInput } from "@tenon/contracts";
import { getEmailTemplateContentOutputSchema } from "@tenon/contracts";

// A version's content never changes once its hash names it, so a read stays fresh for the session.
export function getEmailTemplateContentQueryOptions(input: GetEmailTemplateContentInput) {
  const original = orpcQuery.email.getTemplateContent.queryOptions({ input });
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      getEmailTemplateContentOutputSchema.parse(await original.queryFn(context)),
    staleTime: Infinity,
  });
}

export function useGetEmailTemplateContent(input: GetEmailTemplateContentInput) {
  return useQuery(getEmailTemplateContentQueryOptions(input));
}

// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearEmailTemplateContentCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.email.getTemplateContent.key() });
}
