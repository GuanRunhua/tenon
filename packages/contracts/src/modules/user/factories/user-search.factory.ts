import type { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import { userSchema } from "#/modules/user/schemas/user.schema.ts";

export const userSearchConfig = createSearchConfig({
  item: userSchema,
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    email: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true, sort: true },
  },
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});

export type ListUsersInput = z.output<typeof userSearchConfig.input>;
export type ListUsersOutput = z.output<typeof userSearchConfig.output>;
