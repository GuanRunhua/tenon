import { defineTableConfig } from "#/components/tenon/tenon-table/factories/table-config.factory.ts";
import { getEmailTemplateListQueryOptions } from "#/lib/apis/email/get-email-template-list.api.ts";
import { emailTemplateSearchConfig } from "@tenon/contracts";

// One row per template key, paged by offset over all of them.
export const emailTemplateTableConfig = defineTableConfig(emailTemplateSearchConfig, {
  queryOptions: getEmailTemplateListQueryOptions,
});
