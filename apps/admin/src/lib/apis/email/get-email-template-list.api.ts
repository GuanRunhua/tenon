import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { emailTemplateSearchConfig } from "@tenon/contracts";

type Input = z.input<typeof emailTemplateSearchConfig.offsetInput>;
type Page = z.output<typeof emailTemplateSearchConfig.offsetOutput>;
// A table binding reads exactly a page's rows and pagination.
type ListPage = Omit<Page, "provider">;

// The list pages by offset only and names the provider kind beside its rows; validate before key
// construction and before exposing rows.
function createListQuery(input: Input) {
  const original = orpcQuery.email.listTemplates.queryOptions({
    input: emailTemplateSearchConfig.offsetInput.parse(input),
  });
  const queryFn = async (context: Parameters<typeof original.queryFn>[0]) =>
    emailTemplateSearchConfig.offsetOutput.parse(await original.queryFn(context));
  return {
    queryKey: original.queryKey,
    queryFn,
    placeholderData: keepPreviousData,
    staleTime: 1000,
  };
}

// The table binding's view of the shared entry.
export function getEmailTemplateListQueryOptions(input: Input) {
  const query = createListQuery(input);
  return {
    ...queryOptions<ListPage, TenonClientError, ListPage, typeof query.queryKey>(query),
    queryFn: query.queryFn,
  };
}

// The page's view of the same entry, which also holds the provider kind.
export function useGetEmailTemplateList(input: Input) {
  const query = createListQuery(input);
  return useQuery(queryOptions<Page, TenonClientError, Page, typeof query.queryKey>(query));
}

// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearEmailTemplateListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.email.listTemplates.key() });
}

// A test send changes the test template's last send.
export function invalidateEmailTemplateLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.email.listTemplates.key() });
}
