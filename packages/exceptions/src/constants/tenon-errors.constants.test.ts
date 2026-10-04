import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "./tenon-errors.constants.ts";

it("keeps registered keys, numbers and semantic domains unique", () => {
  const entries = Object.entries(TENON_ERRORS);
  expect(entries).toHaveLength(15);
  expect(new Set(entries.map(([, definition]) => definition.codeNumber)).size).toBe(15);
  const domains = {
    UNAUTHORIZED: 10,
    FORBIDDEN: 10,
    NOT_FOUND: 10,
    CONFLICT: 10,
    BAD_REQUEST: 10,
    METHOD_NOT_ALLOWED: 10,
    INTERNAL_SERVER_ERROR: 10,
    ACCOUNT_DISABLED: 11,
    PASSWORD_SETUP_REQUIRED: 11,
    INVALID_EMAIL_OR_PASSWORD: 12,
    INVALID_TOKEN: 12,
    RESET_PASSWORD_DISABLED: 12,
    TOO_MANY_REQUESTS: 12,
    PASSWORD_REUSED: 20,
    PASSWORD_SETUP_NOT_REQUIRED: 20,
  };
  for (const [key, definition] of entries) {
    expect(definition.code).toBe(key);
    expect(definition.codeNumber).toBeGreaterThanOrEqual(10000);
    expect(definition.codeNumber).toBeLessThan(100000);
    expect(Math.trunc(definition.codeNumber / 1000)).toBe(domains[definition.code]);
    expect([
      "validation",
      "unauthorized",
      "forbidden",
      "not_found",
      "conflict",
      "business",
      "internal",
      "rate_limited",
    ]).toContain(definition.kind);
  }
});
