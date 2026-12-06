import { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import { userSchema } from "#/modules/user/schemas/user.schema.ts";

const userRoleScopeSchema = z.object({ roleId: z.uuid().optional() });
const baseUserSearchConfig = createSearchConfig({
  item: userSchema,
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    email: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true },
    twoFactorEnabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true, sort: true },
    lastSignInAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true, sort: true },
  },
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});

// Member scope is independent of searchable row fields and survives every normalization boundary.
export const userSearchConfig = {
  ...baseUserSearchConfig,
  input: baseUserSearchConfig.input.and(userRoleScopeSchema),
  offsetInput: baseUserSearchConfig.offsetInput.and(userRoleScopeSchema),
  cursorInput: baseUserSearchConfig.cursorInput.and(userRoleScopeSchema),
};

export type ListUsersInput = z.output<typeof userSearchConfig.input>;
export type ListUsersOutput = z.output<typeof userSearchConfig.output>;
