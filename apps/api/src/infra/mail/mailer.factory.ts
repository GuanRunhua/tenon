import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

import { createLogMailProvider } from "./providers/log.provider.ts";
import type { SendMail } from "./types/mail.types.ts";

// undefined means no provider is configured.
export function createMailer(config: Config, log: Logger): SendMail | undefined {
  switch (config.MAIL_PROVIDER) {
    case "log":
      return createLogMailProvider(log);
    case undefined:
      return undefined;
  }
}
