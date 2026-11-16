import type { ResponseHeadersPluginContext } from "@orpc/server/plugins";

import type { Auth } from "#/infra/auth/auth.factory.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { Db } from "#/infra/db/db.factory.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

export type Actor = Auth["$Infer"]["Session"]["user"];

export type RequestContext = ResponseHeadersPluginContext & {
  config: Config;
  db: Db;
  auth: Auth;
  sendEmail?: SendEmail;
  log: Logger;
  requestId: string;
  traceId: string;
  headers: Headers;
  idempotencyKey?: string;
  idempotency?: IdempotencyRequest;
};
