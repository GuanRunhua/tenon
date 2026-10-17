import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { userSearchConfig } from "@tenon/contracts";

// User lists page by offset and share this one declaration.
export const userTableConfig = defineTableConfig(userSearchConfig, {
  queryOptions: getUserListQueryOptions,
});
