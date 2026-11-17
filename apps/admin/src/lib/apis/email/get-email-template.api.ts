import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { GetEmailTemplateInput } from "@tenon/contracts";
import { getEmailTemplateOutputSchema } from "@tenon/contracts";

// One template with its versions and their send counts, validated before it reaches the cache.
export function getEmailTemplateQueryOptions(input: GetEmailTemplateInput) {
  const original = orpcQuery.email.getTemplate.queryOptions({ input });
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      getEmailTemplateOutputSchema.parse(await original.queryFn(context)),
  });
}

// The template's page is this read, so a failure without data, such as an unknown key's NOT_FOUND,
// propagates to the route's error page; a failed refresh keeps the page.
export function useGetEmailTemplate(input: GetEmailTemplateInput) {
  return useQuery({
    ...getEmailTemplateQueryOptions(input),
    throwOnError: (_error, query) => query.state.data === undefined,
  });
}

// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearEmailTemplateCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.email.getTemplate.key() });
}

// A test send changes the test template's last send and counts.
export function invalidateEmailTemplates(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.email.getTemplate.key() });
}
