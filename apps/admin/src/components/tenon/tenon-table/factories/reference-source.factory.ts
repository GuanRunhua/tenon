import type { QueryKey } from "@tanstack/react-query";

import type {
  ReferenceDefinition,
  ReferenceOption,
  ReferenceQueryDefinition,
  ReferenceSource,
} from "../types/tenon-table.types.ts";

// Encapsulate the complete native definition; adapting IDs here never changes its raw Query cache.
export function createReferenceSource<FnData, QueryError, Data, Key extends QueryKey>(
  source: ReferenceQueryDefinition<FnData, QueryError, Data, Key>,
): ReferenceSource {
  const optionsById = new Map<string, ReferenceOption>();
  const definition: ReferenceDefinition<FnData, QueryError, Data, Key> = {
    getQueryOptions: source.getQueryOptions,
    transform: (data) => {
      const page = source.transform(data);
      const options = [...(source.nullOption ? [source.nullOption] : []), ...page.options];
      for (const option of options) {
        optionsById.set(option.id, option);
      }
      return {
        options: options.map((option) => ({ ...option, value: option.id })),
        nextPageParam: null,
        isTruncated: page.isTruncated,
      };
    },
  };
  return {
    withDefinition: (consumer) => consumer(definition),
    getOption: (id) => optionsById.get(id),
    knownOptions: source.knownOptions,
    nullOption: source.nullOption,
  };
}
