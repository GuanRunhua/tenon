import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { getEmailMessageListQueryOptions } from "#/lib/apis/email/get-email-message-list.api.ts";
import { emailMessageSearchConfig } from "@tenon/contracts";

// The API accepts cursor requests only: the delivery log grows with every email.
export const emailMessageTableConfig = defineTableConfig(emailMessageSearchConfig, {
  pagination: "cursor",
  queryOptions: getEmailMessageListQueryOptions,
});
