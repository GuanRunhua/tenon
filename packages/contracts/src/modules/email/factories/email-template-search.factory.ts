import type { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import {
  emailProviderKindSchema,
  emailTemplateSchema,
} from "#/modules/email/schemas/email-template.schema.ts";

const baseEmailTemplateSearchConfig = createSearchConfig({
  item: emailTemplateSchema,
  fields: {
    templateKey: { valueType: VALUE_TYPES.TEXT, sort: true },
  },
  defaultSort: "templateKey",
  defaultPageSize: 20,
});

// The list pages by offset only and also names the provider kind, so the page can tell whether a
// test email can be sent.
export const emailTemplateSearchConfig = {
  ...baseEmailTemplateSearchConfig,
  offsetOutput: baseEmailTemplateSearchConfig.offsetOutput.extend({
    provider: emailProviderKindSchema,
  }),
};

export type ListEmailTemplatesInput = z.output<typeof emailTemplateSearchConfig.offsetInput>;
export type ListEmailTemplatesOutput = z.output<typeof emailTemplateSearchConfig.offsetOutput>;
