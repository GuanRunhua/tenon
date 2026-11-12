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

it("defaults to production without an email provider", () => {
  const config = loadConfig(VALID_SOURCE);
  expect(config.APP_ENV).toBe("production");
  expect(Object.hasOwn(config, "EMAIL_PROVIDER")).toBe(false);
});

it("rejects the log email provider in production, including when the environment is unset", () => {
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

it("rejects unknown environments and email providers", () => {
  expect(() => loadConfig({ ...VALID_SOURCE, APP_ENV: "staging" })).toThrow(
    /^Invalid API configuration: APP_ENV$/,
  );
  expect(() =>
    loadConfig({ ...VALID_SOURCE, APP_ENV: "development", EMAIL_PROVIDER: "smtp" }),
  ).toThrow(/^Invalid API configuration: EMAIL_PROVIDER$/);
});

it("requires a Resend key and sender when Resend is selected", () => {
  const source = { ...VALID_SOURCE, EMAIL_PROVIDER: "resend" };
  expect(() => loadConfig(source)).toThrow(
    /^Invalid API configuration: RESEND_API_KEY, EMAIL_FROM$/,
  );
  expect(() => loadConfig({ ...source, RESEND_API_KEY: "re_test" })).toThrow(
    /^Invalid API configuration: EMAIL_FROM$/,
  );
  expect(() => loadConfig({ ...source, EMAIL_FROM: "Tenon <no-reply@example.test>" })).toThrow(
    /^Invalid API configuration: RESEND_API_KEY$/,
  );
  expect(() => loadConfig({ ...source, RESEND_API_KEY: "", EMAIL_FROM: "" })).toThrow(
    /^Invalid API configuration: RESEND_API_KEY, EMAIL_FROM$/,
  );
  expect(
    loadConfig({
      ...source,
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "Tenon <no-reply@example.test>",
    }),
  ).toMatchObject({
    APP_ENV: "production",
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "Tenon <no-reply@example.test>",
  });
});

it("keeps the Resend webhook secret optional and treats an empty one as unset", () => {
  const source = {
    ...VALID_SOURCE,
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "Tenon <no-reply@example.test>",
  };
  expect(loadConfig(source)).not.toHaveProperty("RESEND_WEBHOOK_SECRET");
  expect(loadConfig({ ...source, RESEND_WEBHOOK_SECRET: "" })).toMatchObject({
    RESEND_WEBHOOK_SECRET: undefined,
  });
  expect(loadConfig({ ...source, RESEND_WEBHOOK_SECRET: "whsec_test" })).toMatchObject({
    RESEND_WEBHOOK_SECRET: "whsec_test",
  });
});

it("defaults email assets to the public origin and normalizes a configured HTTP base URL", () => {
  expect(
    loadConfig({ ...VALID_SOURCE, BETTER_AUTH_URL: "https://admin.example.test/api/auth/" })
      .EMAIL_ASSET_BASE_URL,
  ).toBe("https://admin.example.test");
  expect(
    loadConfig({ ...VALID_SOURCE, EMAIL_ASSET_BASE_URL: "https://cdn.example.test/email/" })
      .EMAIL_ASSET_BASE_URL,
  ).toBe("https://cdn.example.test/email");
  expect(() =>
    loadConfig({ ...VALID_SOURCE, EMAIL_ASSET_BASE_URL: "ftp://cdn.example.test" }),
  ).toThrow(/^Invalid API configuration: EMAIL_ASSET_BASE_URL$/);
});

it("treats empty optional email settings as unset", () => {
  const config = loadConfig({
    ...VALID_SOURCE,
    EMAIL_PROVIDER: "",
    RESEND_API_KEY: "",
    EMAIL_FROM: "",
    EMAIL_ASSET_BASE_URL: "",
  });
  expect(config.EMAIL_PROVIDER).toBeUndefined();
  expect(config.RESEND_API_KEY).toBeUndefined();
  expect(config.EMAIL_FROM).toBeUndefined();
  expect(config.EMAIL_ASSET_BASE_URL).toBe("http://localhost:3000");
});
