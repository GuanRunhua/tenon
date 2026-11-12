import { os } from "#/infra/orpc/orpc.base.ts";

import { listEmailMessages } from "./services/email-message-list.service.ts";

// Reading the delivery log is not a management write, so it records no audit entry.
export const emailRouter = {
  listMessages: os.email.listMessages.handler(({ context, input }) =>
    listEmailMessages(context.db, input),
  ),
};
