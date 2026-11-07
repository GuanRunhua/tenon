import { Hono } from "hono";
import { contextStorage } from "hono/context-storage";
import { expect, it, vi } from "vite-plus/test";

import { createLogger } from "#/infra/log/logger.factory.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";

import { createBackgroundTasks } from "./background-tasks.factory.ts";

it("waits for every pending task and logs an unexpected rejection once", async () => {
  const tasks = createBackgroundTasks();
  const pending = Promise.withResolvers<void>();
  const failure = Promise.withResolvers<void>();
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const app = new Hono<{ Variables: { log: Logger } }>();
  app.use(contextStorage());
  app.get("/", (context) => {
    context.set(
      "log",
      createLogger({
        requestId: "background-rejection",
        level: "error",
        service: "tenon-api",
        runtime: "node",
      }),
    );
    tasks.run(pending.promise);
    tasks.run(failure.promise);
    return context.text("ok");
  });
  await app.request("/");
  const settled = vi.fn<() => void>();
  const drained = tasks.settled().then(settled);
  failure.reject(new Error("unexpected task failure"));
  await expect.poll(() => output.mock.calls.length).toBe(1);
  expect(settled).not.toHaveBeenCalled();
  pending.resolve();
  await drained;
  await tasks.settled();
  expect(settled).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({
    msg: "Background task failed",
    requestId: "background-rejection",
    error: { message: "unexpected task failure" },
  });
});
