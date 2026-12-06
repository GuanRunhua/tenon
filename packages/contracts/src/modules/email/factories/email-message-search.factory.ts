import type { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { createSearchConfig } from "#/common/factories/search-config.factory.ts";
import { emailMessageSchema } from "#/modules/email/schemas/email-message.schema.ts";

// The keyword searches the recipient address; status is the reader-facing one, derived by the API.
export const emailMessageSearchConfig = createSearchConfig({
  item: emailMessageSchema,
  fields: {
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    templateKey: { valueType: VALUE_TYPES.ENUM, filter: true },
    recipient: { valueType: VALUE_TYPES.TEXT, keyword: true },
  },
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});

export type ListEmailMessagesInput = z.output<typeof emailMessageSearchConfig.cursorInput>;
export type ListEmailMessagesOutput = z.output<typeof emailMessageSearchConfig.cursorOutput>;
