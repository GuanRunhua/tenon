import { expect, it } from "vite-plus/test";

import { loadConfig } from "./config.loader.ts";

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

const VALID_SOURCE = {
  DATABASE_URL: "postgresql://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  TRUSTED_IP_HEADER: "x-real-ip",
  APP_VERSION: "test",
  APP_COMMIT: "test",
};

it("defaults to production without a mail provider", () => {
  const config = loadConfig(VALID_SOURCE);
  expect(config.APP_ENV).toBe("production");
  expect(Object.hasOwn(config, "EMAIL_PROVIDER")).toBe(false);
});

it("rejects the log mail provider in production, including when the environment is unset", () => {
  const sources = [
    { ...VALID_SOURCE, EMAIL_PROVIDER: "log" },
    { ...VALID_SOURCE, APP_ENV: "production", EMAIL_PROVIDER: "log" },
  ];
  expect(sources).toHaveLength(2);
  for (const source of sources) {
    expect(() => loadConfig(source)).toThrow(/^Invalid API configuration: EMAIL_PROVIDER$/);
  }
  for (const APP_ENV of ["development", "test"] as const) {
    expect(loadConfig({ ...VALID_SOURCE, APP_ENV, EMAIL_PROVIDER: "log" })).toMatchObject({
      APP_ENV,
      EMAIL_PROVIDER: "log",
    });
  }
});

it("rejects unknown environments and mail providers", () => {
  expect(() => loadConfig({ ...VALID_SOURCE, APP_ENV: "staging" })).toThrow(
    /^Invalid API configuration: APP_ENV$/,
  );
  expect(() =>
    loadConfig({ ...VALID_SOURCE, APP_ENV: "development", EMAIL_PROVIDER: "smtp" }),
  ).toThrow(/^Invalid API configuration: EMAIL_PROVIDER$/);
});
