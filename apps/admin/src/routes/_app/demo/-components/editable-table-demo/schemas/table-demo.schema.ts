import { z } from "zod";

import { createListSearchSchema } from "#/components/tenon/tenon-table/utils/list-search.util.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

export const tableDemoRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  budget: z.number().nullable(),
  enabled: z.boolean(),
  memo: z.string(),
  revision: z.number().int(),
});

export const tableDemoFormSchema = z.object({
  name: z.string().min(1).max(64),
  budget: z.number().min(0).max(10000).nullable(),
  enabled: z.boolean(),
  memo: z.string().max(500),
  localNote: z.string(),
});

export const tableDemoWriteSchema = z.strictObject({
  recordId: z.string(),
  expectedRevision: z.number().int(),
  changes: tableDemoFormSchema.omit({ localNote: true }),
});

export const tableDemoSearchConfig = createSearchConfig({
  item: tableDemoRecordSchema,
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    budget: { valueType: VALUE_TYPES.NUMBER, search: true, sort: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    memo: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
  },
  defaultSort: "name",
  defaultPageSize: 20,
});

export const tableDemoSearchSchema = createListSearchSchema(tableDemoSearchConfig);
