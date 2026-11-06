import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

import { createLogEmailProvider } from "./providers/log.provider.ts";
import type { SendEmail } from "./types/email.types.ts";

// undefined means no provider is configured.
export function createEmailSender(config: Config, log: Logger): SendEmail | undefined {
  switch (config.EMAIL_PROVIDER) {
    case "log":
      return createLogEmailProvider(log);
    case undefined:
      return undefined;
  }
}
