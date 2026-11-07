import { Hono } from "hono";
import { contextStorage } from "hono/context-storage";
import { expect, it, vi } from "vite-plus/test";

import type { AuthObservationVariables } from "#/infra/auth/types/auth-observation.types.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";

import { runEmailCallback } from "./run-email-callback.util.ts";

it("logs a callback rejection once with its captured request ID after the response", async () => {
  const output = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = Promise.withResolvers<void>();
  const completed = Promise.withResolvers<void>();
  const app = new Hono<{ Variables: AuthObservationVariables }>();
  app.use(contextStorage());
  app.get("/", (context) => {
    context.set("requestId", "late-email-callback");
    context.set(
      "log",
      createLogger({
        requestId: "late-email-callback",
        level: "error",
        service: "tenon-api",
        runtime: "node",
      }),
    );
    void runEmailCallback("auth.password-reset", "user-1", async (requestId) => {
      expect(requestId).toBe("late-email-callback");
      await failure.promise;
    }).then(completed.resolve, completed.reject);
    return context.text("response returned");
  });
  const response = await app.request("/");
  expect(await response.text()).toBe("response returned");
  expect(output).not.toHaveBeenCalled();
  failure.reject(new Error("late callback failure"));
  await completed.promise;
  expect(output).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({
    msg: "Email callback failed",
    requestId: "late-email-callback",
    templateKey: "auth.password-reset",
    phase: "auth.callback",
    userId: "user-1",
    error: { message: "late callback failure" },
  });
});
