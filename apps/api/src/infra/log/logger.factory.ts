import type { Config } from "#/infra/config/schemas/config.schema.ts";

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 } as const;
type Fields = Record<string, string | number | boolean | null>;

export function createLogger(requestId: string, minimumLevel: Config["LOG_LEVEL"]) {
  function write(level: Config["LOG_LEVEL"], msg: string, fields?: Fields) {
    if (LEVELS[level] <= LEVELS[minimumLevel]) {
      console[level](JSON.stringify({ ...fields, level, msg, requestId }));
    }
  }

  return {
    error: (msg: string, fields?: Fields) => write("error", msg, fields),
    warn: (msg: string, fields?: Fields) => write("warn", msg, fields),
    info: (msg: string, fields?: Fields) => write("info", msg, fields),
    debug: (msg: string, fields?: Fields) => write("debug", msg, fields),
  };
}

export type Logger = ReturnType<typeof createLogger>;
