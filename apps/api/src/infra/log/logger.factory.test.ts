import { expect, it, vi } from "vite-plus/test";

import { TenonInternalException } from "@tenon/exceptions";

import { createLogger } from "./logger.factory.ts";

it("writes one JSON line with bound context and bounded original diagnostics", () => {
  const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  const cause = Object.assign(new Error("original\nmessage"), {
    sql: "not copied",
    data: "not copied",
  });
  cause.cause = cause;
  const error = new TenonInternalException({ message: "internal detail", cause });
  const log = createLogger({
    requestId: "logger-test",
    level: "error",
    service: "tenon-api",
    runtime: "node",
    environment: "test",
    version: "v1",
    commit: "abc",
  });
  log
    .child({ context: "account", operation: "old" })
    .child({ operation: "account.me" })
    .error("Failed", { error });
  expect(errorLog).toHaveBeenCalledTimes(1);
  const line = errorLog.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected JSON log output");
  }
  expect(line.split("\n")).toHaveLength(1);
  expect(JSON.parse(line)).toMatchObject({
    timestamp: expect.any(String),
    level: "error",
    msg: "Failed",
    requestId: "logger-test",
    service: "tenon-api",
    runtime: "node",
    environment: "test",
    version: "v1",
    commit: "abc",
    context: "account",
    operation: "account.me",
    error: {
      type: "TenonInternalException",
      code: "INTERNAL_SERVER_ERROR",
      kind: "internal",
      message: "internal detail",
      stack: expect.any(String),
      causes: [{ type: "Error", message: "original\nmessage", stack: expect.any(String) }],
    },
  });
  expect(line).not.toContain("not copied");
});

it("filters levels and prevents a broken console from replacing an operation result", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {
    throw new Error("sink failed");
  });
  const log = createLogger({
    requestId: "logger-test",
    level: "error",
    service: "tenon-api",
    runtime: "node",
  });
  log.info("Ignored");
  expect(info).not.toHaveBeenCalled();
  expect(() => log.error("Failed", { error: new Error("original failure") })).not.toThrow();
});
