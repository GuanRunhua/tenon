import type { ResponseHeadersPluginContext } from "@orpc/server/plugins";

import type { Auth } from "#infra/auth/create-auth.ts";
import type { Config } from "#infra/config/config.schema.ts";
import type { Db } from "#infra/db/create-db.ts";
import type { Logger } from "#infra/log/create-logger.ts";

export type Actor = Auth["$Infer"]["Session"]["user"];

export type RequestContext = ResponseHeadersPluginContext & {
  config: Config;
  db: Db;
  auth: Auth;
  log: Logger;
  headers: Headers;
};
