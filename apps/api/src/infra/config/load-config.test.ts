import { expect, it } from "vitest";

import { loadConfig } from "./load-config.ts";

it("validates configuration without echoing malformed secret values", () => {
  expect(() =>
    loadConfig({ DATABASE_URL: "not-a-url-with-private-value", BETTER_AUTH_SECRET: "private" }),
  ).toThrow("Invalid API configuration: DATABASE_URL, BETTER_AUTH_SECRET");
  let caughtError: unknown;
  try {
    loadConfig({ DATABASE_URL: "not-a-url-with-private-value", BETTER_AUTH_SECRET: "private" });
  } catch (error) {
    caughtError = error;
  }
  expect(caughtError).toBeInstanceOf(Error);
  expect(String(caughtError)).not.toContain("private");
});

it("rejects missing and empty authentication secrets", () => {
  const source = {
    DATABASE_URL: "postgresql://localhost/test",
    BETTER_AUTH_URL: "http://localhost:3000",
    TRUSTED_IP_HEADER: "x-real-ip",
    APP_VERSION: "test",
    APP_COMMIT: "test",
  };
  expect(() => loadConfig(source)).toThrow("Invalid API configuration: BETTER_AUTH_SECRET");
  expect(() => loadConfig({ ...source, BETTER_AUTH_SECRET: "" })).toThrow(
    "Invalid API configuration: BETTER_AUTH_SECRET",
  );
});
