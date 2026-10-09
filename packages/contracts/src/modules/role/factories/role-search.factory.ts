import type { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import { roleSchema } from "#/modules/role/schemas/role.schema.ts";

export const roleSearchConfig = createSearchConfig({
  item: roleSchema,
  fields: {
    key: { valueType: VALUE_TYPES.TEXT, keyword: true, sort: true },
    nameEn: { valueType: VALUE_TYPES.TEXT, keyword: true },
    nameZh: { valueType: VALUE_TYPES.TEXT, keyword: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, sort: true },
  },
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});

export type ListRolesInput = z.output<typeof roleSearchConfig.offsetInput>;
export type ListRolesOutput = z.output<typeof roleSearchConfig.offsetOutput>;
