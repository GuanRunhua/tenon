import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "./tenon-errors.constants.ts";

it("keeps registered keys, numbers and semantic domains unique", () => {
  const entries = Object.entries(TENON_ERRORS);
  expect(entries).toHaveLength(49);
  expect(new Set(entries.map(([, definition]) => definition.codeNumber)).size).toBe(49);
  const domains = {
    UNAUTHORIZED: 10,
    FORBIDDEN: 10,
    NOT_FOUND: 10,
    CONFLICT: 10,
    BAD_REQUEST: 10,
    METHOD_NOT_ALLOWED: 10,
    INTERNAL_SERVER_ERROR: 10,
    IDEMPOTENCY_KEY_REUSED: 10,
    EDIT_CONFLICT: 10,
    PAYLOAD_TOO_LARGE: 10,
    ACCOUNT_DISABLED: 11,
    PASSWORD_SETUP_REQUIRED: 11,
    EMAIL_DELIVERY_FAILED: 11,
    EMAIL_OUTCOME_UNCONFIRMED: 11,
    EMAIL_UNAVAILABLE: 11,
    INVALID_EMAIL_OR_PASSWORD: 12,
    INVALID_TOKEN: 12,
    INVALID_PASSWORD: 12,
    RESET_PASSWORD_DISABLED: 12,
    TOO_MANY_REQUESTS: 12,
    INVALID_CODE: 12,
    INVALID_BACKUP_CODE: 12,
    TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 12,
    INVALID_TWO_FACTOR_COOKIE: 12,
    OTP_HAS_EXPIRED: 12,
    TOTP_ALREADY_ENABLED: 12,
    TWO_FACTOR_NOT_ENABLED: 12,
    OTP_NOT_CONFIGURED: 12,
    OTP_NOT_ENABLED: 12,
    TOTP_NOT_ENABLED: 12,
    TOTP_NOT_CONFIGURED: 12,
    BACKUP_CODES_NOT_ENABLED: 12,
    ACCOUNT_TEMPORARILY_LOCKED: 12,
    PASSKEY_CONFIRMATION_REQUIRED: 12,
    PASSKEY_NOT_FOUND: 12,
    AUTHENTICATION_FAILED: 12,
    CHALLENGE_NOT_FOUND: 12,
    PASSWORD_REUSED: 20,
    PASSWORD_SETUP_NOT_REQUIRED: 20,
    USER_PROTECTED: 21,
    USER_STATE_CONFLICT: 21,
    EMAIL_TAKEN: 21,
    EMAIL_BELONGS_TO_DELETED_USER: 21,
    SETUP_EMAIL_UNAVAILABLE: 21,
    ROLE_KEY_TAKEN: 22,
    ROLE_KEY_BELONGS_TO_DELETED_ROLE: 22,
    ROLE_NAME_TAKEN: 22,
    ROLE_NAME_BELONGS_TO_DELETED_ROLE: 22,
    ROLE_STATE_CONFLICT: 22,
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

const USER_ERROR_IDENTITIES = [
  {
    code: "USER_PROTECTED",
    codeNumber: 21001,
    kind: "forbidden",
    message: "This user cannot be modified.",
  },
  {
    code: "USER_STATE_CONFLICT",
    codeNumber: 21002,
    kind: "conflict",
    message: "The user's current state does not allow this operation.",
  },
  {
    code: "EMAIL_TAKEN",
    codeNumber: 21003,
    kind: "conflict",
    message: "This email address is already in use.",
  },
  {
    code: "EMAIL_BELONGS_TO_DELETED_USER",
    codeNumber: 21004,
    kind: "conflict",
    message: "This email address belongs to a deleted user.",
  },
  {
    code: "SETUP_EMAIL_UNAVAILABLE",
    codeNumber: 21005,
    kind: "conflict",
    message: "Password setup email is unavailable.",
  },
];

it("covers all five user-management business errors", () => {
  expect(USER_ERROR_IDENTITIES).toHaveLength(5);
});

it.each(USER_ERROR_IDENTITIES)("registers the stable user error $code", (identity) => {
  const definition = Object.values(TENON_ERRORS).find(({ code }) => code === identity.code);

  expect(definition).toMatchObject(identity);
  expect(definition && Object.hasOwn(definition, "data")).toBe(
    identity.code === "EMAIL_BELONGS_TO_DELETED_USER",
  );
});

it("registers wrong-current-password feedback as native presentation only", () => {
  expect(TENON_ERRORS).toHaveProperty("INVALID_PASSWORD", {
    code: "INVALID_PASSWORD",
    codeNumber: 12005,
    kind: "business",
    message: "The current password is incorrect.",
  });
});

it("registers native passkey outcomes as Better Auth presentation codes", () => {
  const passkeyErrors = [
    { code: "PASSKEY_CONFIRMATION_REQUIRED", codeNumber: 12019, kind: "forbidden" },
    { code: "PASSKEY_NOT_FOUND", codeNumber: 12020, kind: "unauthorized" },
    { code: "AUTHENTICATION_FAILED", codeNumber: 12021, kind: "unauthorized" },
    { code: "CHALLENGE_NOT_FOUND", codeNumber: 12022, kind: "business" },
  ];
  expect(passkeyErrors).toHaveLength(4);
  for (const identity of passkeyErrors) {
    const definition = Object.values(TENON_ERRORS).find(({ code }) => code === identity.code);
    expect(definition).toMatchObject(identity);
    expect(definition && Object.hasOwn(definition, "data")).toBe(false);
  }
});
