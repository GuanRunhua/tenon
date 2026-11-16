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

it("binds independent child request IDs without allowing per-call fields to replace context", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const parent = createLogger({
    requestId: "parent",
    level: "info",
    service: "tenon-api",
    runtime: "node",
  });
  const first = parent.child({ requestId: "first" });
  const nested = first.child({ requestId: "nested" });
  const second = parent.child({ requestId: "second" });
  for (const log of [parent, first, nested, second, parent]) {
    log.info("Delivered", {
      requestId: "per-call",
      service: "per-call",
      runtime: "per-call",
      timestamp: "per-call",
      level: "per-call",
      msg: "per-call",
    });
  }
  const rows = info.mock.calls.map(([line]) => JSON.parse(String(line)));
  expect(rows.map((row) => row.requestId)).toStrictEqual([
    "parent",
    "first",
    "nested",
    "second",
    "parent",
  ]);
  for (const row of rows) {
    expect(row).toMatchObject({
      service: "tenon-api",
      runtime: "node",
      level: "info",
      msg: "Delivered",
    });
    expect(row.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  }
});

it("writes the context or child trace ID as trace_id and omits it without one", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const options = {
    requestId: "trace",
    level: "info",
    service: "tenon-api",
    runtime: "node",
  } as const;
  const parent = createLogger({ ...options, traceId: "a".repeat(32) });
  const loggers = [
    parent,
    parent.child({ trace_id: "b".repeat(32) }),
    parent.child({ operation: "account.me" }),
    createLogger(options),
  ];
  for (const log of loggers) {
    log.info("Traced", { trace_id: "per-call" });
  }
  const rows = info.mock.calls.map(([line]) => JSON.parse(String(line)));
  expect(rows.map((row) => row.trace_id)).toStrictEqual([
    "a".repeat(32),
    "b".repeat(32),
    "a".repeat(32),
    undefined,
  ]);
  expect(rows[3]).not.toHaveProperty("trace_id");
  expect(rows[3]).not.toHaveProperty("traceId");
  expect(rows[0]).not.toHaveProperty("traceId");
});
