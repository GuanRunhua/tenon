import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { getRoleListQueryOptions } from "#/lib/apis/role/get-role-list.api.ts";
import { roleSearchConfig } from "@tenon/contracts";

// Role lists page by offset and share this one declaration.
export const roleTableConfig = defineTableConfig(roleSearchConfig, {
  queryOptions: getRoleListQueryOptions,
});
