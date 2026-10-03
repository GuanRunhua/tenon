import { expect, it, vi } from "vitest";

import { loadConfig } from "#/infra/config/config.loader.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";

import { createMailer } from "./mailer.factory.ts";

const SOURCE = {
  DATABASE_URL: "postgresql://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "test",
  APP_COMMIT: "test",
  APP_ENV: "development",
};

it("writes each message as one JSON log line with the log provider", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const sendMail = createMailer(
    loadConfig({ ...SOURCE, MAIL_PROVIDER: "log" }),
    createLogger("mail-test", "info"),
  );
  if (!sendMail) {
    throw new Error("Expected the log provider");
  }
  const message = { to: "person@example.test", subject: "Subject", text: "Line one\nLine two" };
  await expect(sendMail(message)).resolves.toBeUndefined();

  expect(info).toHaveBeenCalledTimes(1);
  const line = info.mock.calls[0]?.[0];
  if (typeof line !== "string") {
    throw new Error("Expected a structured log");
  }
  expect(JSON.parse(line)).toStrictEqual({
    ...message,
    level: "info",
    msg: "Mail message",
    requestId: "mail-test",
  });
});

it("configures no provider when MAIL_PROVIDER is unset", () => {
  expect(createMailer(loadConfig(SOURCE), createLogger("mail-test", "info"))).toBeUndefined();
});
