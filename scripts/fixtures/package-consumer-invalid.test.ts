import { z } from "zod";

import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";
const item = z.object({
  id: z.uuid(),
  name: z.string(),
  count: z.number(),
  state: z.enum(["active", "disabled"]),
  q: z.string(),
});
const fields = {
  name: { valueType: VALUE_TYPES.TEXT, sort: true },
  state: { valueType: VALUE_TYPES.ENUM, filter: true },
} as const;
const invalidFields = { ...fields, secret: { valueType: VALUE_TYPES.TEXT } } as const;
createSearchConfig({
  item,
  fields: { ...fields, secret: { valueType: VALUE_TYPES.TEXT } },
  defaultSort: "name",
}); // invalid
createSearchConfig({ item, fields: invalidFields, defaultSort: "name" }); // invalid
createSearchConfig({ item, fields, defaultSort: "state" }); // invalid
createSearchConfig({
  item,
  fields: { ...fields, count: { valueType: VALUE_TYPES.NUMBER, keyword: true } },
  defaultSort: "name",
}); // invalid
createSearchConfig({
  item,
  fields: { ...fields, count: { valueType: VALUE_TYPES.ENUM } },
  defaultSort: "name",
}); // invalid
createSearchConfig({
  item,
  fields: { ...fields, q: { valueType: VALUE_TYPES.TEXT, filter: true } },
  defaultSort: "name",
}); // invalid
createSearchConfig({
  item,
  fields: { name: { valueType: VALUE_TYPES.TEXT } },
  defaultSort: "name",
}); // invalid
createSearchConfig({ item: z.object({ name: z.string() }), fields, defaultSort: "name" }); // invalid
createSearchConfig({ item, fields, defaultSort: "name", defaultPageSize: 10 }); // invalid
createSearchConfig({
  item,
  fields: { ...fields, count: { valueType: VALUE_TYPES.BOOLEAN, filter: true } },
  defaultSort: "name",
}); // invalid
