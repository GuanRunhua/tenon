import { z } from "zod";

import type { ListDefinition } from "@tenon/contracts";

import { toInstantFilterTree } from "./filter-tree.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";

// Derive the request from the validated URL and finish at the operation's own input boundary.
export function toListInput<Definition extends ListDefinition>(
  search: unknown,
  definition: Definition,
): z.output<Definition["input"]> {
  const parsed = createListSearchSchema(definition).parse(search);
  const inputSchema: Definition["input"] = definition.input;
  return z.parse(inputSchema, {
    ...parsed,
    ...(parsed.filter ? { filter: toInstantFilterTree(parsed.filter, definition.filters) } : {}),
  });
}
