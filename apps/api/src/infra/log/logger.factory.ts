import type { Config } from "#/infra/config/schemas/config.schema.ts";

import { describeError } from "./utils/describe-error.util.ts";

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 } as const;
type Primitive = string | number | boolean | null;
// libraryError carries a raw failure that a library only logged, beside the boundary's own error.
type Fields<Values> = {
  [Key in keyof Values]: Key extends "error" | "libraryError" ? unknown : Primitive;
};
type LogMethod = <Values extends Record<string, unknown>>(
  msg: string,
  fields?: Values & Fields<Values>,
) => void;

export type LoggerOptions = {
  requestId: string;
  // A request's W3C trace ID, written as `trace_id` like OpenTelemetry's JSON logs.
  traceId?: string;
  level: Config["LOG_LEVEL"];
  service: string;
  runtime: "node" | "worker";
  environment?: Config["APP_ENV"];
  version?: string;
  commit?: string;
};
export type Logger = {
  error: LogMethod;
  warn: LogMethod;
  info: LogMethod;
  debug: LogMethod;
  child: (fields: Record<string, Primitive>) => Logger;
};

// Each logger owns its immutable context so concurrent requests never share diagnostic state.
export function createLogger(options: LoggerOptions): Logger {
  const { level: minimumLevel, traceId, ...context } = options;
  // Child loggers add scalar context without sharing mutable state with their parent.
  function bind(bound: Record<string, Primitive>): Logger {
    // Serialize one filtered record and contain sink failures at the logging boundary.
    function write<Values extends Record<string, unknown>>(
      level: Config["LOG_LEVEL"],
      msg: string,
      fields?: Values & Fields<Values>,
    ) {
      if (LEVELS[level] > LEVELS[minimumLevel]) {
        return;
      }
      try {
        console[level](
          JSON.stringify({
            ...bound,
            ...fields,
            ...context,
            requestId: bound.requestId ?? context.requestId,
            trace_id: bound.trace_id ?? traceId,
            timestamp: new Date().toISOString(),
            level,
            msg,
            ...(fields && Object.hasOwn(fields, "error") && { error: describeError(fields.error) }),
            ...(fields?.libraryError !== undefined && {
              libraryError: describeError(fields.libraryError),
            }),
          }),
        );
      } catch {
        // Logging is best effort; sink or serialization failures must not replace the original result.
      }
    }
    return {
      error: (msg, fields) => write("error", msg, fields),
      warn: (msg, fields) => write("warn", msg, fields),
      info: (msg, fields) => write("info", msg, fields),
      debug: (msg, fields) => write("debug", msg, fields),
      child: (fields) => bind({ ...bound, ...fields }),
    };
  }
  return bind({});
}
