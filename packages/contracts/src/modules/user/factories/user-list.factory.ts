import type { z } from "zod";

import { FILTER_FIELD_TYPES, LIST_PAGINATION } from "#/common/constants/list-query.constants.ts";
import { defineListQuery } from "#/common/factories/list-query.factory.ts";
import { userSchema, userStatusSchema } from "#/modules/user/schemas/user.schema.ts";

export const userListDefinition = defineListQuery({
  item: userSchema,
  pagination: LIST_PAGINATION.OFFSET,
  search: ["name", "email"],
  quickFilters: { status: userStatusSchema },
  filters: {
    name: { type: FILTER_FIELD_TYPES.TEXT },
    email: { type: FILTER_FIELD_TYPES.TEXT },
    createdAt: { type: FILTER_FIELD_TYPES.DATE },
  },
  sort: ["name", "createdAt"],
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});

export type ListUsersInput = z.infer<typeof userListDefinition.input>;
export type ListUsersOutput = z.infer<typeof userListDefinition.output>;
